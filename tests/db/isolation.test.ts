import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { changeStatus, deleteApplications, fetchApplicationDetail, updateApplication } from '@/lib/applications/actions';
import { withUser } from '@/lib/db';
import { applications, savedViews, statusChanges, workspaces } from '@/lib/db/schema';
import { getOwnedWorkspace } from '@/lib/workspaces/queries';
import { admin, closeAdmin, makeWorkspace } from '../helpers/db';
import { isNotFound, redirectTarget, thrownDigest } from '../helpers/next';
import { actAs, createTestUser, deleteTestUser, type TestUser } from '../helpers/users';

describe('app_server role', () => {
  const raw = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  afterAll(() => raw.end());

  it('cannot read any table without switching to app_user (withUser)', async () => {
    await expect(raw`select * from workspaces`).rejects.toThrow(/permission denied/);
    await expect(raw`select * from applications`).rejects.toThrow(/permission denied/);
  });
});

describe('pooled connection reuse', () => {
  // max: 1 → 兩筆交易一定用同一條連線，模擬連線池把連線交給下一個請求。
  const raw = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  let U: TestUser;
  let ws: Awaited<ReturnType<typeof makeWorkspace>>;

  beforeAll(async () => {
    U = await createTestUser('pool');
    ws = await makeWorkspace(U, 'pool');
  });

  afterAll(async () => {
    await raw.end();
    await deleteTestUser(U);
  });

  it('a later transaction on the same connection without a user id sees nothing', async () => {
    const asUser = await raw.begin(async (tx) => {
      await tx`select set_config('app.user_id', ${U.id}, true)`;
      await tx`set local role app_user`;
      return tx`select id from workspaces`;
    });
    expect(asUser.map((r) => r.id)).toEqual([ws.id]);

    const anonymous = await raw.begin(async (tx) => {
      await tx`set local role app_user`;
      return tx`select id from workspaces`;
    });
    expect(anonymous).toHaveLength(0);
  });
});

describe('two users cannot see each other', () => {
  let A: TestUser, B: TestUser;
  let wsA: Awaited<ReturnType<typeof makeWorkspace>>, wsB: Awaited<ReturnType<typeof makeWorkspace>>;
  let appA: string, appB: string;

  beforeAll(async () => {
    [A, B] = await Promise.all([createTestUser('iso-a'), createTestUser('iso-b')]);
    [wsA, wsB] = await Promise.all([makeWorkspace(A, 'A の活動'), makeWorkspace(B, 'B の活動')]);
    [{ id: appA }] = await admin`insert into applications (workspace_id, company, status_option_id, stage)
      values (${wsA.id}, 'A社', ${wsA.options['未応募']}, 0) returning id`;
    [{ id: appB }] = await admin`insert into applications (workspace_id, company, status_option_id, stage)
      values (${wsB.id}, 'B社', ${wsB.options['書類審査中']}, 1) returning id`;
    await admin`insert into status_changes (application_id, from_label, to_label) values (${appB}, '未応募', '書類審査中')`;
    await admin`insert into saved_views (workspace_id) values (${wsB.id})`;
  });

  afterAll(async () => {
    actAs(null);
    await Promise.all([deleteTestUser(A), deleteTestUser(B)]);
    await closeAdmin();
  });

  it('withUser only returns the current user’s rows (RLS)', async () => {
    actAs(A);
    const seen = await withUser(async (tx) => ({
      ws: await tx.select({ id: workspaces.id }).from(workspaces),
      apps: await tx.select({ id: applications.id }).from(applications),
      changes: await tx.select({ id: statusChanges.id }).from(statusChanges),
      views: await tx.select({ id: savedViews.workspaceId }).from(savedViews),
    }));
    expect(seen.ws.map((r) => r.id)).toEqual([wsA.id]);
    expect(seen.apps.map((r) => r.id)).toEqual([appA]);
    expect(seen.changes).toEqual([]);
    expect(seen.views).toEqual([]);
  });

  it('actions on another user’s workspace are rejected and leave their data unchanged', async () => {
    actAs(A);
    expect(isNotFound(await thrownDigest(updateApplication(wsB.id, appB, { company: '乗っ取り' })))).toBe(true);
    expect(isNotFound(await thrownDigest(changeStatus(wsB.id, [appB], wsB.options['内定'])))).toBe(true);
    expect(isNotFound(await thrownDigest(deleteApplications(wsB.id, [appB])))).toBe(true);

    const [b] = await admin`select company, stage from applications where id = ${appB}`;
    expect(b).toEqual({ company: 'B社', stage: 1 });
  });

  it('a batch on my own workspace that includes someone else’s id is rejected as a whole', async () => {
    actAs(A);
    const res = await deleteApplications(wsA.id, [appA, appB]);
    expect(res.ok).toBe(false);
    const [{ n }] = await admin`select count(*)::int as n from applications where id in (${appA}, ${appB})`;
    expect(n).toBe(2);
  });

  it('cannot read another user’s status history', async () => {
    actAs(A);
    await expect(fetchApplicationDetail(wsA.id, appB)).resolves.toEqual({ history: [], events: [] });
    expect(isNotFound(await thrownDigest(fetchApplicationDetail(wsB.id, appB)))).toBe(true);
  });

  it('switching users is honoured on every call (no stale per-request cache)', async () => {
    actAs(A);
    await expect(getOwnedWorkspace(wsA.id)).resolves.toMatchObject({ id: wsA.id });
    actAs(B);
    expect(isNotFound(await thrownDigest(getOwnedWorkspace(wsA.id)))).toBe(true);
    await expect(getOwnedWorkspace(wsB.id)).resolves.toMatchObject({ id: wsB.id });
    actAs(A);
    expect(isNotFound(await thrownDigest(getOwnedWorkspace(wsB.id)))).toBe(true);
  });

  it('signed-out calls redirect to /login', async () => {
    actAs(null);
    expect(redirectTarget(await thrownDigest(updateApplication(wsA.id, appA, { memo: 'x' })))).toBe('/login');
  });
});
