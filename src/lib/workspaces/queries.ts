import 'server-only';
import { and, desc, eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { withUser } from '@/lib/db';
import { profiles, workspaces } from '@/lib/db/schema';
import type { WorkspaceSummary } from './landing';
import { UUID_PATTERN } from './schemas';

export type Workspace = typeof workspaces.$inferSelect;
export type Profile = typeof profiles.$inferSelect;

export const listWorkspaces = cache(async (): Promise<WorkspaceSummary[]> =>
  withUser((tx, user) =>
    tx
      .select({
        id: workspaces.id,
        name: workspaces.name,
        archivedAt: workspaces.archivedAt,
        createdAt: workspaces.createdAt,
      })
      .from(workspaces)
      .where(eq(workspaces.ownerId, user.id))
      .orderBy(desc(workspaces.createdAt)),
  ),
);

/**
 * 取得自己擁有的 workspace。id 格式不對、不存在、或不是自己的，一律 404，
 * 不透露該 workspace 是否存在。RLS 也只回傳自己的，owner 條件是雙重保險。
 */
export const getOwnedWorkspace = cache(async (id: string): Promise<Workspace> => {
  if (!UUID_PATTERN.test(id)) notFound();

  const [ws] = await withUser((tx, user) =>
    tx
      .select()
      .from(workspaces)
      .where(and(eq(workspaces.id, id), eq(workspaces.ownerId, user.id))),
  );
  if (!ws) notFound();
  return ws;
});

export const getProfile = cache(async (): Promise<Profile> => {
  const [profile] = await withUser((tx, user) =>
    tx.select().from(profiles).where(eq(profiles.userId, user.id)),
  );
  if (!profile) throw new Error('profile not found');
  return profile;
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
