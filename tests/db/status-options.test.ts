import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { saveStatusOptions } from '@/lib/status-options/actions';
import type { SaveStatusOptionsInput } from '@/lib/status-options/draft';
import { ja } from '@/messages/ja';
import { admin, closeAdmin, makeWorkspace } from '../helpers/db';
import { actAs, createTestUser, deleteTestUser, type TestUser } from '../helpers/users';

const t = ja.statusOptions;
let U: TestUser;
let ws: Awaited<ReturnType<typeof makeWorkspace>>;

beforeAll(async () => {
  U = await createTestUser('opts');
  actAs(U);
});
beforeEach(async () => {
  ws = await makeWorkspace(U);
});
afterAll(async () => {
  actAs(null);
  await deleteTestUser(U);
  await closeAdmin();
});

const options = () =>
  admin`select id, label, stage, color, sort_order from status_options where workspace_id = ${ws.id} order by sort_order`;
const addApp = async (label: string, stage: number) =>
  (await admin`insert into applications (workspace_id, company, status_option_id, stage)
    values (${ws.id}, 'X', ${ws.options[label]}, ${stage}) returning id`)[0].id as string;

/** 目前的選項原樣轉成 payload（什麼都沒改）。 */
async function base(): Promise<SaveStatusOptionsInput> {
  const rows = await options();
  return { options: rows.map((o) => ({ id: o.id, label: o.label, stage: o.stage, color: o.color })), deleteIds: [] };
}
const without = (p: SaveStatusOptionsInput, label: string) => p.options.filter((o) => o.label !== label);

/** 拒絕的情況：回傳錯誤，且選項完全沒變。 */
async function expectRejected(input: SaveStatusOptionsInput, error: string) {
  const before = await options();
  await expect(saveStatusOptions(ws.id, input)).resolves.toEqual({ ok: false, error });
  expect(await options()).toEqual(before);
}

describe('saveStatusOptions', () => {
  it('saves additions, edits, reorder and deletions in one call', async () => {
    const p = await base();
    const opts = without(p, '内定辞退').map((o) =>
      o.label === '書類審査中' ? { ...o, label: '書類選考', stage: 2, color: 'pink' } : o,
    );
    const input = {
      options: [{ label: ' カジュアル面談 ', stage: 1, color: 'yellow' }, ...opts],
      deleteIds: [ws.options['内定辞退']],
    };
    const res = await saveStatusOptions(ws.id, input);
    expect(res.ok).toBe(true);

    const rows = await options();
    expect(rows.map((o) => o.label)).toEqual(['カジュアル面談', ...opts.map((o) => o.label)]);
    expect(rows.map((o) => o.sort_order)).toEqual(rows.map((_, i) => (i + 1) * 10));
    expect(rows[0]).toMatchObject({ label: 'カジュアル面談', stage: 1, color: 'yellow' });
    expect(rows.find((o) => o.id === ws.options['書類審査中'])).toMatchObject({ label: '書類選考', stage: 2, color: 'pink' });
    expect(rows.some((o) => o.label === '内定辞退')).toBe(false);
    expect(res.options!.map((o) => [o.id, o.label, o.stage, o.color, o.sortOrder])).toEqual(
      rows.map((o) => [o.id, o.label, o.stage, o.color, o.sort_order]),
    );
  });

  it('does not recalculate applications when a stage changes', async () => {
    const app = await addApp('書類審査中', 1);
    const p = await base();
    p.options = p.options.map((o) => (o.label === '書類審査中' ? { ...o, stage: 2 } : o));
    await expect(saveStatusOptions(ws.id, p)).resolves.toMatchObject({ ok: true });
    expect((await admin`select stage from applications where id = ${app}`)[0].stage).toBe(1);
  });

  it('swaps two labels', async () => {
    const p = await base();
    p.options = p.options.map((o) =>
      o.label === '一次面接' ? { ...o, label: '二次面接' } : o.label === '二次面接' ? { ...o, label: '一次面接' } : o,
    );
    await expect(saveStatusOptions(ws.id, p)).resolves.toMatchObject({ ok: true });
    const rows = await options();
    expect(rows.find((o) => o.id === ws.options['一次面接'])!.label).toBe('二次面接');
    expect(rows.find((o) => o.id === ws.options['二次面接'])!.label).toBe('一次面接');
  });

  it('rejects a duplicate label after trimming', async () => {
    const p = await base();
    await expectRejected({ ...p, options: [...p.options, { label: ' 内定 ', stage: 4, color: 'green' }] }, t.duplicateLabel);
  });

  it('rejects deleting an option in use, writing nothing else either', async () => {
    await addApp('書類審査中', 1);
    const p = await base();
    await expectRejected(
      {
        options: [...without(p, '書類審査中'), { label: '新しい進捗', stage: 1, color: 'gray' }],
        deleteIds: [ws.options['書類審査中']],
      },
      t.inUseCannotDelete('書類審査中'),
    );
  });

  it('rejects a list that does not match the current options', async () => {
    const p = await base();
    const other = await makeWorkspace(U, '別');
    // 漏掉一個
    await expectRejected({ ...p, options: without(p, '未応募') }, t.notFound);
    // 多了別的 workspace 的 id
    await expectRejected(
      { ...p, options: [...p.options, { id: other.options['未応募'], label: 'よそ', stage: 0, color: 'gray' }] },
      t.notFound,
    );
    // 同一個 id 出現兩次
    const first = p.options[0];
    await expectRejected({ options: p.options, deleteIds: [first.id!] }, t.notFound);
  });

  it('refuses to leave no options', async () => {
    const p = await base();
    await expectRejected({ options: [], deleteIds: p.options.map((o) => o.id!) }, t.lastOne);
  });

  it('rejects invalid values', async () => {
    const p = await base();
    await expectRejected({ ...p, options: [...p.options, { label: 'x', stage: 7, color: 'blue' }] }, t.invalidStage);
    await expectRejected({ ...p, options: [...p.options, { label: 'x', stage: 1, color: 'neon' }] }, t.invalidColor);
    await expectRejected({ ...p, options: [...p.options, { label: '  ', stage: 1, color: 'gray' }] }, t.labelRequired);
  });

  it('is rejected in an archived workspace', async () => {
    const p = await base();
    await admin`update workspaces set archived_at = now() where id = ${ws.id}`;
    await expectRejected(p, ja.workspace.archivedReadOnly);
  });
});
