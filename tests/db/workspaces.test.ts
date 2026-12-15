import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withUser } from '@/lib/db';
import { pgErrorOf } from '@/lib/db/errors';
import { profiles, workspaces } from '@/lib/db/schema';
import { updateProfile } from '@/lib/profile/actions';
import {
  archiveWorkspace,
  createWorkspace,
  deleteWorkspace,
  unarchiveWorkspace,
  updateWorkspace,
} from '@/lib/workspaces/actions';
import { DEFAULT_STATUS_OPTIONS } from '@/lib/workspaces/defaults';
import { ja } from '@/messages/ja';
import { admin, closeAdmin, makeWorkspace } from '../helpers/db';
import { form, redirectTarget, thrownDigest } from '../helpers/next';
import { actAs, createTestUser, deleteTestUser, type TestUser } from '../helpers/users';

let U: TestUser;
beforeAll(async () => {
  U = await createTestUser('ws');
  actAs(U);
});
afterAll(async () => {
  actAs(null);
  await deleteTestUser(U);
  await closeAdmin();
});

const wsForm = (over: Record<string, string> = {}) => form({ name: '2026 秋', startedOn: '2026-12-01', note: '', ...over });

describe('createWorkspace', () => {
  it('creates the workspace with the default status options and redirects to it', async () => {
    const target = redirectTarget(await thrownDigest(createWorkspace(null, wsForm({ name: '新しい活動' }))));
    const id = target!.split('/').pop()!;
    const [ws] = await admin`select name, owner_id from workspaces where id = ${id}`;
    expect(ws).toEqual({ name: '新しい活動', owner_id: U.id });
    const opts = await admin`select label from status_options where workspace_id = ${id} order by sort_order`;
    expect(opts.map((o) => o.label)).toEqual(DEFAULT_STATUS_OPTIONS.map((o) => o.label));
    expect(await admin`select label, color, sort_order from source_options where workspace_id = ${id} order by sort_order`).toEqual([
      { label: '自己応募', color: 'green', sort_order: 10 },
      { label: 'LinkedInヘッドハンター', color: 'blue', sort_order: 20 },
    ]);
  });

  it('validates the name', async () => {
    await expect(createWorkspace(null, wsForm({ name: '   ' }))).resolves.toMatchObject({ ok: false, error: ja.workspace.nameRequired });
    await expect(createWorkspace(null, wsForm({ name: 'x'.repeat(101) }))).resolves.toMatchObject({ ok: false, error: ja.workspace.nameTooLong });
  });
});

describe('archiving', () => {
  let ws: Awaited<ReturnType<typeof makeWorkspace>>;
  beforeAll(async () => {
    ws = await makeWorkspace(U, '封存テスト');
  });

  it('blocks edits through actions and through the DB trigger, and unarchive re-enables them', async () => {
    await expect(archiveWorkspace(ws.id)).resolves.toEqual({ ok: true });
    await expect(updateWorkspace(ws.id, null, wsForm({ name: '改名' }))).resolves.toMatchObject({
      ok: false,
      error: ja.workspace.archivedReadOnly,
    });

    // 不經過 action 直接 update，也會被 trigger 擋下
    const err = await withUser((tx) => tx.update(workspaces).set({ name: '直接' }).where(eq(workspaces.id, ws.id))).catch((e) => e);
    expect(pgErrorOf(err)?.message).toMatch(/workspace is archived/);

    await expect(unarchiveWorkspace(ws.id)).resolves.toEqual({ ok: true });
    await expect(updateWorkspace(ws.id, null, wsForm({ name: '改名' }))).resolves.toMatchObject({ ok: true });
    const [row] = await admin`select name from workspaces where id = ${ws.id}`;
    expect(row.name).toBe('改名');
  });
});

describe('deleteWorkspace', () => {
  it('requires the exact name and cascades to applications', async () => {
    const ws = await makeWorkspace(U, '削除テスト');
    await admin`insert into applications (workspace_id, company, status_option_id, stage) values (${ws.id}, 'X', ${ws.options['未応募']}, 0)`;

    await expect(deleteWorkspace(ws.id, null, form({ confirmation: '削除テスト ' }))).resolves.toMatchObject({
      ok: false,
      error: ja.workspace.deleteMismatch,
    });
    expect(redirectTarget(await thrownDigest(deleteWorkspace(ws.id, null, form({ confirmation: '削除テスト' }))))).toBe('/');
    const [{ n }] = await admin`select count(*)::int as n from applications where workspace_id = ${ws.id}`;
    expect(n).toBe(0);
  });
});

describe('profile checks', () => {
  const profileForm = (over: Record<string, string>) =>
    form({ displayName: 'テスト', notifyEmail: U.email, timezone: 'Asia/Tokyo', digestTime: '21:00', ...over });

  it('rejects an unknown time zone and non-5-minute digest times', async () => {
    await expect(updateProfile(null, profileForm({ timezone: 'Mars/Base' }))).resolves.toMatchObject({ error: ja.profile.invalidTimezone });
    await expect(updateProfile(null, profileForm({ digestTime: '21:03' }))).resolves.toMatchObject({ error: ja.profile.invalidDigestTime });
    await expect(updateProfile(null, profileForm({ timezone: 'Europe/Paris' }))).resolves.toMatchObject({ ok: true });
  });

  it('the DB itself rejects bad values, and pgErrorOf exposes the reason through Drizzle’s wrapper', async () => {
    const tz = await withUser((tx, user) => tx.update(profiles).set({ timezone: 'Mars/Base' }).where(eq(profiles.userId, user.id))).catch((e) => e);
    expect(pgErrorOf(tz)?.message).toMatch(/invalid timezone/);
    const time = await withUser((tx, user) => tx.update(profiles).set({ digestTime: '21:03' }).where(eq(profiles.userId, user.id))).catch((e) => e);
    expect(pgErrorOf(time)?.constraint).toBe('profiles_digest_time_check');
  });
});
