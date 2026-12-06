'use server';

import { and, asc, eq, max } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { firstIssue, type ActionResult } from '@/lib/action-result';
import { statusOptionColumns } from '@/lib/applications/queries';
import { applyStatusChange } from '@/lib/applications/rules';
import { STATUS_COLORS } from '@/components/badge';
import { withUser } from '@/lib/db';
import { pgErrorOf } from '@/lib/db/errors';
import { applications, statusOptions } from '@/lib/db/schema';
import { ensureWritable } from '@/lib/workspaces/guards';
import { getOwnedWorkspace, getProfile, todayIn } from '@/lib/workspaces/queries';
import { UUID_PATTERN } from '@/lib/workspaces/schemas';
import { ja } from '@/messages/ja';

const t = ja.statusOptions;

const optionInputSchema = z.object({
  label: z.string().trim().min(1, { error: t.labelRequired }).max(50, { error: t.labelTooLong }),
  stage: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.null()], {
    error: t.invalidStage,
  }),
  color: z.enum(STATUS_COLORS as [string, ...string[]], { error: t.invalidColor }),
});

/** client 傳來的形狀；值的範圍由 optionInputSchema 驗證。 */
export type StatusOptionInput = { label: string; stage: number | null; color: string };

class ActionError extends Error {}

function toError(e: unknown): ActionResult {
  if (e instanceof ActionError) return { ok: false, error: e.message };
  const pg = pgErrorOf(e);
  if (pg?.constraint === 'status_options_workspace_id_label_key') return { ok: false, error: t.duplicateLabel };
  if (pg?.message.includes('row-level security')) return { ok: false, error: ja.workspace.archivedReadOnly };
  console.error(e);
  return { ok: false, error: ja.common.unexpectedError };
}

async function writable(workspaceId: string) {
  const ws = await getOwnedWorkspace(workspaceId);
  return { ws, blocked: ensureWritable(ws) };
}

function done(workspaceId: string): ActionResult {
  revalidatePath(`/workspaces/${workspaceId}`, 'layout');
  return { ok: true };
}

export async function createStatusOption(workspaceId: string, input: StatusOptionInput): Promise<ActionResult> {
  const { ws, blocked } = await writable(workspaceId);
  if (blocked) return blocked;
  const parsed = optionInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  try {
    await withUser(async (tx) => {
      const [{ top }] = await tx
        .select({ top: max(statusOptions.sortOrder) })
        .from(statusOptions)
        .where(eq(statusOptions.workspaceId, ws.id));
      await tx.insert(statusOptions).values({ ...parsed.data, workspaceId: ws.id, sortOrder: (top ?? 0) + 10 });
    });
    return done(ws.id);
  } catch (e) {
    return toError(e);
  }
}

/** 改名、改到達階段、改顏色。改到達階段不重算已在使用的應募（設計文件第 6 節）。 */
export async function updateStatusOption(
  workspaceId: string,
  optionId: string,
  input: StatusOptionInput,
): Promise<ActionResult> {
  const { ws, blocked } = await writable(workspaceId);
  if (blocked) return blocked;
  if (!UUID_PATTERN.test(optionId)) return { ok: false, error: t.notFound };
  const parsed = optionInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  try {
    await withUser(async (tx) => {
      const updated = await tx
        .update(statusOptions)
        .set(parsed.data)
        .where(and(eq(statusOptions.workspaceId, ws.id), eq(statusOptions.id, optionId)))
        .returning({ id: statusOptions.id });
      if (updated.length === 0) throw new ActionError(t.notFound);
    });
    return done(ws.id);
  } catch (e) {
    return toError(e);
  }
}

/** 和相鄰的選項交換 sort_order。已經在最前／最後就不動。 */
export async function moveStatusOption(
  workspaceId: string,
  optionId: string,
  direction: 'up' | 'down',
): Promise<ActionResult> {
  const { ws, blocked } = await writable(workspaceId);
  if (blocked) return blocked;

  try {
    await withUser(async (tx) => {
      const options = await tx
        .select({ id: statusOptions.id, sortOrder: statusOptions.sortOrder })
        .from(statusOptions)
        .where(eq(statusOptions.workspaceId, ws.id))
        .orderBy(asc(statusOptions.sortOrder));
      const i = options.findIndex((o) => o.id === optionId);
      if (i < 0) throw new ActionError(t.notFound);
      const j = direction === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= options.length) return;
      const [a, b] = [options[i], options[j]];
      // 交換兩者的 sort_order；兩者剛好相同時，往移動方向多錯開 1，確保順序真的有變。
      const [aOrder, bOrder] = a.sortOrder === b.sortOrder ? [b.sortOrder + (direction === 'up' ? -1 : 1), a.sortOrder] : [b.sortOrder, a.sortOrder];
      await tx.update(statusOptions).set({ sortOrder: aOrder }).where(eq(statusOptions.id, a.id));
      await tx.update(statusOptions).set({ sortOrder: bOrder }).where(eq(statusOptions.id, b.id));
    });
    return done(ws.id);
  } catch (e) {
    return toError(e);
  }
}

/**
 * 刪除選項。使用中的選項必須指定改派目標：同一筆交易裡把那些應募逐筆走改進捗的流程
 * （stage、變更紀錄、応募日），再刪除選項。至少要保留一個選項。
 */
export async function deleteStatusOption(
  workspaceId: string,
  optionId: string,
  reassignToId: string | null,
): Promise<ActionResult> {
  const { ws, blocked } = await writable(workspaceId);
  if (blocked) return blocked;
  const today = todayIn((await getProfile()).timezone);

  try {
    await withUser(async (tx) => {
      const options = await tx.select(statusOptionColumns).from(statusOptions).where(eq(statusOptions.workspaceId, ws.id));
      const target = options.find((o) => o.id === optionId);
      if (!target) throw new ActionError(t.notFound);
      if (options.length <= 1) throw new ActionError(t.lastOne);

      const using = await tx
        .select({
          id: applications.id,
          statusOptionId: applications.statusOptionId,
          stage: applications.stage,
          appliedOn: applications.appliedOn,
        })
        .from(applications)
        .where(and(eq(applications.workspaceId, ws.id), eq(applications.statusOptionId, optionId)));

      if (using.length > 0) {
        const next = options.find((o) => o.id === reassignToId);
        if (!next || next.id === optionId) throw new ActionError(t.reassignRequired);
        for (const app of using) await applyStatusChange(tx, app, next, today, target.label);
      }
      await tx.delete(statusOptions).where(eq(statusOptions.id, optionId));
    });
    return done(ws.id);
  } catch (e) {
    return toError(e);
  }
}
