'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { firstIssue, pickValues, type ActionResult } from '@/lib/action-result';
import { withUser } from '@/lib/db';
import { pgErrorOf } from '@/lib/db/errors';
import { sourceOptions, statusOptions, workspaces } from '@/lib/db/schema';
import { ja } from '@/messages/ja';
import { DEFAULT_SOURCE_OPTIONS, DEFAULT_STATUS_OPTIONS } from './defaults';
import { ensureWritable } from './guards';
import { getOwnedWorkspace } from './queries';
import { workspaceInputSchema } from './schemas';

const WORKSPACE_FIELDS = ['name', 'startedOn', 'note'] as const;

/** DB 的 workspaces_guard trigger 擋下封存中的修改時，回傳唯讀訊息；其他錯誤回傳一般錯誤。 */
function writeError(e: unknown, values?: Record<string, string>): ActionResult {
  const archived = pgErrorOf(e)?.message.includes('workspace is archived');
  return { ok: false, error: archived ? ja.workspace.archivedReadOnly : ja.common.unexpectedError, values };
}

/** 建立 workspace 並帶入預設進捗選項（同一筆交易，任一失敗就全部不留下）。 */
export async function createWorkspace(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const values = pickValues(formData, WORKSPACE_FIELDS);
  const parsed = workspaceInputSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error), values };

  let id: string;
  try {
    id = await withUser(async (tx, user) => {
      const [ws] = await tx
        .insert(workspaces)
        .values({
          ownerId: user.id,
          name: parsed.data.name,
          startedOn: parsed.data.startedOn,
          note: parsed.data.note,
        })
        .returning({ id: workspaces.id });
      await tx
        .insert(statusOptions)
        .values(DEFAULT_STATUS_OPTIONS.map((o) => ({ ...o, workspaceId: ws.id })));
      await tx
        .insert(sourceOptions)
        .values(DEFAULT_SOURCE_OPTIONS.map((o) => ({ ...o, workspaceId: ws.id })));
      return ws.id;
    });
  } catch {
    return { ok: false, error: ja.common.unexpectedError, values };
  }
  // redirect 會丟例外，要在交易外呼叫。
  redirect(`/workspaces/${id}`);
}

export async function updateWorkspace(
  id: string,
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const ws = await getOwnedWorkspace(id);
  const blocked = ensureWritable(ws);
  if (blocked) return blocked;
  const values = pickValues(formData, WORKSPACE_FIELDS);

  const parsed = workspaceInputSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error), values };

  try {
    await withUser((tx) =>
      tx
        .update(workspaces)
        .set({ name: parsed.data.name, startedOn: parsed.data.startedOn, note: parsed.data.note })
        .where(eq(workspaces.id, ws.id)),
    );
  } catch (e) {
    return writeError(e, values);
  }
  revalidatePath(`/workspaces/${ws.id}`, 'layout');
  return { ok: true, message: ja.common.saved };
}

export async function archiveWorkspace(id: string): Promise<ActionResult> {
  const ws = await getOwnedWorkspace(id);
  const blocked = ensureWritable(ws);
  if (blocked) return blocked;

  try {
    await withUser((tx) =>
      tx.update(workspaces).set({ archivedAt: new Date().toISOString() }).where(eq(workspaces.id, ws.id)),
    );
  } catch (e) {
    return writeError(e);
  }
  revalidatePath(`/workspaces/${ws.id}`, 'layout');
  return { ok: true };
}

export async function unarchiveWorkspace(id: string): Promise<ActionResult> {
  const ws = await getOwnedWorkspace(id);

  try {
    await withUser((tx) => tx.update(workspaces).set({ archivedAt: null }).where(eq(workspaces.id, ws.id)));
  } catch (e) {
    return writeError(e);
  }
  revalidatePath(`/workspaces/${ws.id}`, 'layout');
  return { ok: true };
}

/** 封存中的 workspace 也可以刪除。確認文字必須與名稱完全相同（不 trim）。 */
export async function deleteWorkspace(
  id: string,
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const ws = await getOwnedWorkspace(id);

  if (formData.get('confirmation') !== ws.name) {
    return { ok: false, error: ja.workspace.deleteMismatch };
  }

  try {
    await withUser((tx) => tx.delete(workspaces).where(eq(workspaces.id, ws.id)));
  } catch (e) {
    return writeError(e);
  }
  revalidatePath('/', 'layout');
  redirect('/');
}
