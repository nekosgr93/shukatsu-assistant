'use server';

import { revalidatePath } from 'next/cache';
import type { ActionResult } from '@/lib/action-result';
import { withUser } from '@/lib/db';
import { pgErrorOf } from '@/lib/db/errors';
import { savedViews } from '@/lib/db/schema';
import { ensureWritable } from '@/lib/workspaces/guards';
import { getOwnedWorkspace } from '@/lib/workspaces/queries';
import { ja } from '@/messages/ja';
import { viewStateSchema, type ViewState } from './schemas';

/** 把目前的篩選、排序、欄位設定存成這個 workspace 的檢視（每個 workspace 一個）。 */
export async function saveView(workspaceId: string, view: ViewState): Promise<ActionResult> {
  const ws = await getOwnedWorkspace(workspaceId);
  const blocked = ensureWritable(ws);
  if (blocked) return blocked;
  const parsed = viewStateSchema.safeParse(view);
  if (!parsed.success) return { ok: false, error: ja.applications.invalidView };

  try {
    await withUser((tx) =>
      tx
        .insert(savedViews)
        .values({ workspaceId: ws.id, ...parsed.data })
        .onConflictDoUpdate({ target: savedViews.workspaceId, set: parsed.data }),
    );
    revalidatePath(`/workspaces/${ws.id}/applications`);
    return { ok: true };
  } catch (e) {
    if (pgErrorOf(e)?.message.includes('row-level security')) return { ok: false, error: ja.workspace.archivedReadOnly };
    console.error(e);
    return { ok: false, error: ja.common.unexpectedError };
  }
}
