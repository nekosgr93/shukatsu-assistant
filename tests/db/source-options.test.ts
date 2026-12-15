import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { withUser } from '@/lib/db';
import { pgErrorOf } from '@/lib/db/errors';
import { admin, closeAdmin, makeWorkspace } from '../helpers/db';
import { actAs, createTestUser, deleteTestUser, type TestUser } from '../helpers/users';

let U: TestUser;
let U2: TestUser;
let ws: Awaited<ReturnType<typeof makeWorkspace>>;

beforeAll(async () => {
  [U, U2] = await Promise.all([createTestUser('src'), createTestUser('src-other')]);
  actAs(U);
});
beforeEach(async () => {
  actAs(U);
  ws = await makeWorkspace(U);
});
afterAll(async () => {
  actAs(null);
  await deleteTestUser(U);
  await deleteTestUser(U2);
  await closeAdmin();
});

const addApp = async (sourceId: string | null, workspaceId = ws.id, statusId = ws.options['未応募']) =>
  (await admin`insert into applications (workspace_id, company, status_option_id, stage, source_option_id)
    values (${workspaceId}, 'X', ${statusId}, 0, ${sourceId}) returning id`)[0].id as string;

describe('source_options table', () => {
  it('deleting a source sets applications to unset', async () => {
    const app = await addApp(ws.sources['自己応募']);
    await admin`delete from source_options where id = ${ws.sources['自己応募']}`;
    const rows = await admin`select source_option_id, company from applications where id = ${app}`;
    expect(rows).toEqual([{ source_option_id: null, company: 'X' }]);
  });

  it('rejects a source of another workspace', async () => {
    const other = await makeWorkspace(U, 'other');
    const err = await addApp(other.sources['自己応募']).catch((e) => e);
    expect(pgErrorOf(err)?.code).toBe('23503');
  });

  it('another user cannot see sources', async () => {
    actAs(U2);
    const rows = await withUser((tx) => tx.execute(sql`select id from source_options where workspace_id = ${ws.id}`));
    expect(rows).toHaveLength(0);
  });

  it('archived workspace is read-only', async () => {
    await admin`update workspaces set archived_at = now() where id = ${ws.id}`;
    const err = await withUser((tx) =>
      tx.execute(sql`insert into source_options (workspace_id, label, color, sort_order) values (${ws.id}, 'X', 'gray', 99)`),
    ).catch((e) => e);
    expect(pgErrorOf(err)?.message).toMatch(/row-level security/);
  });
});
