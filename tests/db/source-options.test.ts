import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { withUser } from '@/lib/db';
import { pgErrorOf } from '@/lib/db/errors';
import { saveSourceOptions } from '@/lib/source-options/actions';
import type { SaveSourceOptionsInput } from '@/lib/source-options/draft';
import { ja } from '@/messages/ja';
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

const t = ja.statusOptions;
const sources = () =>
  admin`select id, label, color, sort_order from source_options where workspace_id = ${ws.id} order by sort_order`;

/** 目前的來源原樣轉成 payload（什麼都沒改）。 */
async function base(): Promise<SaveSourceOptionsInput> {
  const rows = await sources();
  return { options: rows.map((o) => ({ id: o.id, label: o.label, color: o.color })), deleteIds: [] };
}

/** 拒絕的情況：回傳錯誤，且來源完全沒變。 */
async function expectRejected(input: SaveSourceOptionsInput, error: string) {
  const before = await sources();
  await expect(saveSourceOptions(ws.id, input)).resolves.toEqual({ ok: false, error });
  expect(await sources()).toEqual(before);
}

describe('saveSourceOptions', () => {
  it('saves additions, edits, reorder and deletions in one call', async () => {
    const res = await saveSourceOptions(ws.id, {
      options: [
        { label: ' Wantedly ', color: 'yellow' },
        { id: ws.sources['LinkedInヘッドハンター'], label: 'LinkedIn', color: 'purple' },
      ],
      deleteIds: [ws.sources['自己応募']],
    });
    expect(res.ok).toBe(true);
    const rows = await sources();
    expect(rows.map((o) => [o.label, o.color, o.sort_order])).toEqual([
      ['Wantedly', 'yellow', 10],
      ['LinkedIn', 'purple', 20],
    ]);
    expect(rows[1].id).toBe(ws.sources['LinkedInヘッドハンター']);
    expect(res.options!.map((o) => [o.id, o.label, o.color, o.sortOrder])).toEqual(
      rows.map((o) => [o.id, o.label, o.color, o.sort_order]),
    );
  });

  it('deleting a source in use clears it from applications', async () => {
    const app = await addApp(ws.sources['自己応募']);
    const p = await base();
    const res = await saveSourceOptions(ws.id, {
      options: p.options.filter((o) => o.label !== '自己応募'),
      deleteIds: [ws.sources['自己応募']],
    });
    expect(res.ok).toBe(true);
    expect(await admin`select source_option_id from applications where id = ${app}`).toEqual([{ source_option_id: null }]);
  });

  it('allows saving zero options', async () => {
    const p = await base();
    await expect(saveSourceOptions(ws.id, { options: [], deleteIds: p.options.map((o) => o.id!) })).resolves.toMatchObject({
      ok: true,
      options: [],
    });
    expect(await sources()).toHaveLength(0);
  });

  it('swaps two labels', async () => {
    const p = await base();
    p.options = p.options.map((o) =>
      o.label === '自己応募' ? { ...o, label: 'LinkedInヘッドハンター' } : { ...o, label: '自己応募' },
    );
    await expect(saveSourceOptions(ws.id, p)).resolves.toMatchObject({ ok: true });
    const rows = await sources();
    expect(rows.find((o) => o.id === ws.sources['自己応募'])!.label).toBe('LinkedInヘッドハンター');
  });

  it('rejects a duplicate label after trimming', async () => {
    const p = await base();
    await expectRejected({ ...p, options: [...p.options, { label: ' 自己応募 ', color: 'gray' }] }, t.duplicateLabel);
  });

  it('rejects a list that does not match the current options', async () => {
    const p = await base();
    const other = await makeWorkspace(U, '別');
    await expectRejected({ ...p, options: p.options.slice(1) }, t.notFound);
    await expectRejected({ ...p, options: [...p.options, { id: other.sources['自己応募'], label: 'よそ', color: 'gray' }] }, t.notFound);
    await expectRejected({ options: p.options, deleteIds: [p.options[0].id!] }, t.notFound);
  });

  it('rejects invalid values', async () => {
    const p = await base();
    await expectRejected({ ...p, options: [...p.options, { label: '  ', color: 'gray' }] }, t.labelRequired);
    await expectRejected({ ...p, options: [...p.options, { label: 'x'.repeat(51), color: 'gray' }] }, t.labelTooLong);
    await expectRejected({ ...p, options: [...p.options, { label: 'x', color: 'neon' }] }, t.invalidColor);
  });

  it('is rejected in an archived workspace', async () => {
    const p = await base();
    await admin`update workspaces set archived_at = now() where id = ${ws.id}`;
    await expectRejected(p, ja.workspace.archivedReadOnly);
  });
});
