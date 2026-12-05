import 'server-only';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { requireUser } from '@/lib/auth/require-user';
import type { Database } from '@/lib/supabase/database.types';
import type { WorkspaceSummary } from './landing';
import { UUID_PATTERN } from './schemas';

export type Workspace = Database['public']['Tables']['workspaces']['Row'];

export const listWorkspaces = cache(async (): Promise<WorkspaceSummary[]> => {
  const { supabase, user } = await requireUser();
  const { data, error } = await supabase
    .from('workspaces')
    .select('id, name, archived_at, created_at')
    .eq('owner_id', user.id)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data.map((w) => ({
    id: w.id,
    name: w.name,
    archivedAt: w.archived_at,
    createdAt: w.created_at,
  }));
});

/**
 * 取得自己擁有的 workspace。id 格式不對、不存在、或不是自己的，一律 404，
 * 不透露該 workspace 是否存在。
 */
export const getOwnedWorkspace = cache(async (id: string): Promise<Workspace> => {
  if (!UUID_PATTERN.test(id)) notFound();

  const { supabase, user } = await requireUser();
  const { data, error } = await supabase
    .from('workspaces')
    .select('*')
    .eq('id', id)
    .eq('owner_id', user.id)
    .maybeSingle();

  if (error) throw error;
  if (!data) notFound();
  return data;
});

export const getProfile = cache(async () => {
  const { supabase, user } = await requireUser();
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('user_id', user.id)
    .single();
  if (error) throw error;
  return data;
});

/** 指定時區的今天（YYYY-MM-DD）。 */
export function todayIn(timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
