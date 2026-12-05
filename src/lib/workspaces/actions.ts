'use server';

import { redirect } from 'next/navigation';
import { firstIssue, type ActionResult } from '@/lib/action-result';
import { requireUser } from '@/lib/auth/require-user';
import { ja } from '@/messages/ja';
import { workspaceInputSchema } from './schemas';

export async function createWorkspace(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const { supabase } = await requireUser();

  const parsed = workspaceInputSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const { data: id, error } = await supabase.rpc('create_workspace', {
    p_name: parsed.data.name,
    p_started_on: parsed.data.startedOn,
    p_note: parsed.data.note,
  });

  if (error || !id) return { ok: false, error: ja.common.unexpectedError };
  redirect(`/w/${id}`);
}
