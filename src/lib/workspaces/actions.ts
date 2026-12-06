'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { firstIssue, pickValues, type ActionResult } from '@/lib/action-result';
import { requireUser } from '@/lib/auth/require-user';
import { ja } from '@/messages/ja';
import { ensureWritable } from './guards';
import { getOwnedWorkspace } from './queries';
import { workspaceInputSchema } from './schemas';

const WORKSPACE_FIELDS = ['name', 'startedOn', 'note'] as const;

export async function createWorkspace(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const values = pickValues(formData, WORKSPACE_FIELDS);

  const parsed = workspaceInputSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error), values };

  const { data: id, error } = await supabase.rpc('create_workspace', {
    p_name: parsed.data.name,
    p_started_on: parsed.data.startedOn,
    p_note: parsed.data.note,
  });

  if (error || !id) return { ok: false, error: ja.common.unexpectedError, values };
  redirect(`/workspaces/${id}`);
}

export async function updateWorkspace(
  id: string,
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const ws = await getOwnedWorkspace(id);
  const blocked = ensureWritable(ws);
  if (blocked) return blocked;
  const values = pickValues(formData, WORKSPACE_FIELDS);

  const parsed = workspaceInputSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error), values };

  const { error } = await supabase
    .from('workspaces')
    .update({ name: parsed.data.name, started_on: parsed.data.startedOn, note: parsed.data.note })
    .eq('id', ws.id);

  if (error) return { ok: false, error: ja.common.unexpectedError, values };
  revalidatePath(`/workspaces/${ws.id}`, 'layout');
  return { ok: true, message: ja.common.saved };
}

export async function archiveWorkspace(id: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const ws = await getOwnedWorkspace(id);
  const blocked = ensureWritable(ws);
  if (blocked) return blocked;

  const { error } = await supabase
    .from('workspaces')
    .update({ archived_at: new Date().toISOString() })
    .eq('id', ws.id);

  if (error) return { ok: false, error: ja.common.unexpectedError };
  revalidatePath(`/workspaces/${ws.id}`, 'layout');
  return { ok: true };
}

export async function unarchiveWorkspace(id: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const ws = await getOwnedWorkspace(id);

  const { error } = await supabase.from('workspaces').update({ archived_at: null }).eq('id', ws.id);

  if (error) return { ok: false, error: ja.common.unexpectedError };
  revalidatePath(`/workspaces/${ws.id}`, 'layout');
  return { ok: true };
}

/** 封存中的 workspace 也可以刪除。確認文字必須與名稱完全相同（不 trim）。 */
export async function deleteWorkspace(
  id: string,
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const ws = await getOwnedWorkspace(id);

  if (formData.get('confirmation') !== ws.name) {
    return { ok: false, error: ja.workspace.deleteMismatch };
  }

  const { error } = await supabase.from('workspaces').delete().eq('id', ws.id);
  if (error) return { ok: false, error: ja.common.unexpectedError };

  revalidatePath('/', 'layout');
  redirect('/');
}
