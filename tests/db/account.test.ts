import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteAccount } from '@/lib/profile/actions';
import { ACCOUNT_DELETE_CONFIRMATION } from '@/lib/profile/schemas';
import { ja } from '@/messages/ja';
import { admin, closeAdmin, makeWorkspace } from '../helpers/db';
import { form, redirectTarget, thrownDigest } from '../helpers/next';
import { actAs, createTestUser, deleteTestUser, type TestUser } from '../helpers/users';

describe('deleteAccount', () => {
  let A: TestUser, B: TestUser;
  let wsA: Awaited<ReturnType<typeof makeWorkspace>>, wsB: Awaited<ReturnType<typeof makeWorkspace>>;
  let appA: string;

  beforeEach(async () => {
    [A, B] = await Promise.all([createTestUser('del-a'), createTestUser('del-b')]);
    [wsA, wsB] = await Promise.all([makeWorkspace(A, 'A の活動'), makeWorkspace(B, 'B の活動')]);
    [{ id: appA }] = await admin`insert into applications (workspace_id, company, status_option_id, stage)
      values (${wsA.id}, 'A社', ${wsA.options['未応募']}, 0) returning id`;
    await admin`insert into events (workspace_id, kind, application_id, starts_at, ends_at)
      values (${wsA.id}, 'first', ${appA}, '2026-12-20T01:00:00Z', '2026-12-20T02:00:00Z')`;
    await admin`insert into sessions (id, user_id, token, expires_at)
      values (${`s-${A.id}`}, ${A.id}, ${`t-${A.id}`}, now() + interval '1 day')`;
    await admin`insert into accounts (id, user_id, account_id, provider_id)
      values (${`a-${A.id}`}, ${A.id}, ${`g-${A.id}`}, 'google')`;
  });

  afterAll(async () => {
    actAs(null);
    await closeAdmin();
  });

  it('removes the user and everything they own, and nobody else’s data', async () => {
    actAs(A);
    const digest = await thrownDigest(deleteAccount(null, form({ confirmation: ACCOUNT_DELETE_CONFIRMATION })));
    expect(redirectTarget(digest)).toBe('/login');

    expect(await admin`select id from users where id = ${A.id}`).toHaveLength(0);
    expect(await admin`select user_id from profiles where user_id = ${A.id}`).toHaveLength(0);
    expect(await admin`select id from sessions where user_id = ${A.id}`).toHaveLength(0);
    expect(await admin`select id from accounts where user_id = ${A.id}`).toHaveLength(0);
    expect(await admin`select id from workspaces where id = ${wsA.id}`).toHaveLength(0);
    expect(await admin`select id from applications where workspace_id = ${wsA.id}`).toHaveLength(0);
    expect(await admin`select id from events where workspace_id = ${wsA.id}`).toHaveLength(0);

    expect(await admin`select id from workspaces where id = ${wsB.id}`).toHaveLength(1);
    expect(await admin`select user_id from profiles where user_id = ${B.id}`).toHaveLength(1);

    await deleteTestUser(B);
  });

  it('does nothing when the confirmation text does not match', async () => {
    actAs(A);
    const result = await deleteAccount(null, form({ confirmation: 'x' }));
    expect(result).toEqual({ ok: false, error: ja.profile.deleteMismatch });
    expect(await admin`select id from users where id = ${A.id}`).toHaveLength(1);

    await Promise.all([deleteTestUser(A), deleteTestUser(B)]);
  });
});
