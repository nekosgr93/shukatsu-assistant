'use server';

import { and, asc, count, eq, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { firstIssue, type ActionResult } from '@/lib/action-result';
import { statusOptionColumns } from '@/lib/applications/queries';
import type { StatusOption } from '@/lib/applications/types';
import { STATUS_COLORS } from '@/components/badge';
import { withUser } from '@/lib/db';
import { pgErrorOf } from '@/lib/db/errors';
import { applications, statusOptions } from '@/lib/db/schema';
import { ensureWritable } from '@/lib/workspaces/guards';
import { getOwnedWorkspace } from '@/lib/workspaces/queries';
import { UUID_PATTERN } from '@/lib/workspaces/schemas';
import { ja } from '@/messages/ja';
import type { SaveStatusOptionsInput } from './draft';

const t = ja.statusOptions;

const optionInputSchema = z.object({
  id: z.string().regex(UUID_PATTERN, { error: t.notFound }).optional(),
  label: z.string().trim().min(1, { error: t.labelRequired }).max(50, { error: t.labelTooLong }),
  stage: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.null()], {
    error: t.invalidStage,
  }),
  color: z.enum(STATUS_COLORS as [string, ...string[]], { error: t.invalidColor }),
});

const saveInputSchema = z.object({
  options: z.array(optionInputSchema).min(1, { error: t.lastOne }),
  deleteIds: z.array(z.string().regex(UUID_PATTERN, { error: t.notFound })),
});

class ActionError extends Error {}

function toError(e: unknown): ActionResult {
  if (e instanceof ActionError) return { ok: false, error: e.message };
  const pg = pgErrorOf(e);
  if (pg?.constraint === 'status_options_workspace_id_label_key') return { ok: false, error: t.duplicateLabel };
  if (pg?.message.includes('row-level security')) return { ok: false, error: ja.workspace.archivedReadOnly };
  console.error(e);
  return { ok: false, error: ja.common.unexpectedError };
}

/**
 * 一次保存整組進捗選項：options 是保存後的完整清單（順序即顯示順序，沒有 id 的是新增），
 * deleteIds 是要刪除的既有選項。全部在同一筆交易；使用中的選項不能刪除。
 * 改到達階段不重算已在使用的應募（設計文件第 6 節）。
 */
export async function saveStatusOptions(
  workspaceId: string,
  input: SaveStatusOptionsInput,
): Promise<ActionResult & { options?: StatusOption[] }> {
  const ws = await getOwnedWorkspace(workspaceId);
  const blocked = ensureWritable(ws);
  if (blocked) return blocked;
  const parsed = saveInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const { options: next, deleteIds } = parsed.data;

  try {
    const options = await withUser(async (tx) => {
      const current = await tx.select(statusOptionColumns).from(statusOptions).where(eq(statusOptions.workspaceId, ws.id));
      const byId = new Map(current.map((o) => [o.id, o]));

      // 畫面上的清單必須剛好涵蓋目前所有選項：不多、不少、不重複（也擋下其他 workspace 的 id）
      const sent = [...next.flatMap((o) => (o.id ? [o.id] : [])), ...deleteIds];
      if (new Set(sent).size !== sent.length || sent.length !== current.length || sent.some((id) => !byId.has(id))) {
        throw new ActionError(t.notFound);
      }
      const labels = next.map((o) => o.label);
      if (new Set(labels).size !== labels.length) throw new ActionError(t.duplicateLabel);

      if (deleteIds.length > 0) {
        const used = await tx
          .select({ id: applications.statusOptionId, n: count() })
          .from(applications)
          .where(and(eq(applications.workspaceId, ws.id), inArray(applications.statusOptionId, deleteIds)))
          .groupBy(applications.statusOptionId);
        if (used.length > 0) throw new ActionError(t.inUseCannotDelete(byId.get(used[0].id)!.label));
        await tx.delete(statusOptions).where(and(eq(statusOptions.workspaceId, ws.id), inArray(statusOptions.id, deleteIds)));
      }

      // 名稱有變的先改成暫時名稱，避免 A、B 互換時撞到 unique (workspace_id, label)
      const renamed = next.filter((o) => o.id && byId.get(o.id)!.label !== o.label);
      for (const o of renamed) {
        await tx.update(statusOptions).set({ label: `~${o.id}` }).where(eq(statusOptions.id, o.id!));
      }

      for (const [i, o] of next.entries()) {
        const values = { label: o.label, stage: o.stage, color: o.color, sortOrder: (i + 1) * 10 };
        if (o.id) await tx.update(statusOptions).set(values).where(eq(statusOptions.id, o.id));
        else await tx.insert(statusOptions).values({ ...values, workspaceId: ws.id });
      }

      return tx
        .select(statusOptionColumns)
        .from(statusOptions)
        .where(eq(statusOptions.workspaceId, ws.id))
        .orderBy(asc(statusOptions.sortOrder));
    });
    revalidatePath(`/workspaces/${ws.id}`, 'layout');
    return { ok: true, options };
  } catch (e) {
    return toError(e);
  }
}
