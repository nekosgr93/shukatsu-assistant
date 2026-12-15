'use server';

import { and, asc, eq, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { STATUS_COLORS } from '@/components/badge';
import { firstIssue, type ActionResult } from '@/lib/action-result';
import { sourceOptionColumns } from '@/lib/applications/queries';
import type { SourceOption } from '@/lib/applications/types';
import { withUser } from '@/lib/db';
import { pgErrorOf } from '@/lib/db/errors';
import { sourceOptions } from '@/lib/db/schema';
import { ensureWritable } from '@/lib/workspaces/guards';
import { getOwnedWorkspace } from '@/lib/workspaces/queries';
import { UUID_PATTERN } from '@/lib/workspaces/schemas';
import { ja } from '@/messages/ja';
import type { SaveSourceOptionsInput } from './draft';

// 錯誤訊息和進捗選項共用
const t = ja.statusOptions;

const optionInputSchema = z.object({
  id: z.string().regex(UUID_PATTERN, { error: t.notFound }).optional(),
  label: z.string().trim().min(1, { error: t.labelRequired }).max(50, { error: t.labelTooLong }),
  color: z.enum(STATUS_COLORS as [string, ...string[]], { error: t.invalidColor }),
});

// 和進捗不同：來源可以一個都沒有（應募本來就可以是未設定）
const saveInputSchema = z.object({
  options: z.array(optionInputSchema),
  deleteIds: z.array(z.string().regex(UUID_PATTERN, { error: t.notFound })),
});

class ActionError extends Error {}

function toError(e: unknown): ActionResult {
  if (e instanceof ActionError) return { ok: false, error: e.message };
  const pg = pgErrorOf(e);
  if (pg?.constraint === 'source_options_workspace_id_label_key') return { ok: false, error: t.duplicateLabel };
  if (pg?.message.includes('row-level security')) return { ok: false, error: ja.workspace.archivedReadOnly };
  console.error(e);
  return { ok: false, error: ja.common.unexpectedError };
}

/**
 * 一次保存整組來源選項：options 是保存後的完整清單（順序即顯示順序，沒有 id 的是新增），
 * deleteIds 是要刪除的既有選項。全部在同一筆交易。
 * 刪除使用中的選項時，那些應募的來源由外鍵（on delete set null）清空。
 */
export async function saveSourceOptions(
  workspaceId: string,
  input: SaveSourceOptionsInput,
): Promise<ActionResult & { options?: SourceOption[] }> {
  const ws = await getOwnedWorkspace(workspaceId);
  const blocked = ensureWritable(ws);
  if (blocked) return blocked;
  const parsed = saveInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const { options: next, deleteIds } = parsed.data;

  try {
    const options = await withUser(async (tx) => {
      const current = await tx.select(sourceOptionColumns).from(sourceOptions).where(eq(sourceOptions.workspaceId, ws.id));
      const byId = new Map(current.map((o) => [o.id, o]));

      // 畫面上的清單必須剛好涵蓋目前所有選項：不多、不少、不重複（也擋下其他 workspace 的 id）
      const sent = [...next.flatMap((o) => (o.id ? [o.id] : [])), ...deleteIds];
      if (new Set(sent).size !== sent.length || sent.length !== current.length || sent.some((id) => !byId.has(id))) {
        throw new ActionError(t.notFound);
      }
      const labels = next.map((o) => o.label);
      if (new Set(labels).size !== labels.length) throw new ActionError(t.duplicateLabel);

      if (deleteIds.length > 0) {
        await tx.delete(sourceOptions).where(and(eq(sourceOptions.workspaceId, ws.id), inArray(sourceOptions.id, deleteIds)));
      }

      // 名稱有變的先改成暫時名稱，避免 A、B 互換時撞到 unique (workspace_id, label)
      const renamed = next.filter((o) => o.id && byId.get(o.id)!.label !== o.label);
      for (const o of renamed) {
        await tx.update(sourceOptions).set({ label: `~${o.id}` }).where(eq(sourceOptions.id, o.id!));
      }

      for (const [i, o] of next.entries()) {
        const values = { label: o.label, color: o.color, sortOrder: (i + 1) * 10 };
        if (o.id) await tx.update(sourceOptions).set(values).where(eq(sourceOptions.id, o.id));
        else await tx.insert(sourceOptions).values({ ...values, workspaceId: ws.id });
      }

      return tx
        .select(sourceOptionColumns)
        .from(sourceOptions)
        .where(eq(sourceOptions.workspaceId, ws.id))
        .orderBy(asc(sourceOptions.sortOrder));
    });
    revalidatePath(`/workspaces/${ws.id}`, 'layout');
    return { ok: true, options };
  } catch (e) {
    return toError(e);
  }
}
