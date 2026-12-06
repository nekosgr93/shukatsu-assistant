import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createStatusOption,
  deleteStatusOption,
  moveStatusOption,
  updateStatusOption,
} from '@/lib/status-options/actions';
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

describe('create and update', () => {
  it('appends a trimmed option and validates input', async () => {
    await expect(createStatusOption(ws.id, { label: ' カジュアル面談 ', stage: 1, color: 'yellow' })).resolves.toEqual({ ok: true });
    expect((await options()).at(-1)).toMatchObject({ label: 'カジュアル面談', stage: 1, color: 'yellow' });

    await expect(createStatusOption(ws.id, { label: '一次面接', stage: 2, color: 'blue' })).resolves.toMatchObject({ error: t.duplicateLabel });
    await expect(createStatusOption(ws.id, { label: 'x', stage: 7, color: 'blue' })).resolves.toMatchObject({ error: t.invalidStage });
    await expect(createStatusOption(ws.id, { label: 'x', stage: 1, color: 'neon' })).resolves.toMatchObject({ error: t.invalidColor });
  });

  it('updates label, stage and color without recalculating applications in use', async () => {
    const app = await addApp('書類審査中', 1);
    await expect(updateStatusOption(ws.id, ws.options['書類審査中'], { label: '書類選考', stage: 2, color: 'pink' })).resolves.toEqual({ ok: true });
    const [o] = await admin`select label, stage, color from status_options where id = ${ws.options['書類審査中']}`;
    expect(o).toEqual({ label: '書類選考', stage: 2, color: 'pink' });
    expect((await admin`select stage from applications where id = ${app}`)[0].stage).toBe(1);

    await updateStatusOption(ws.id, ws.options['書類審査中'], { label: '書類選考', stage: null, color: 'pink' });
    expect((await admin`select stage from status_options where id = ${ws.options['書類審査中']}`)[0].stage).toBeNull();
  });
});

describe('moveStatusOption', () => {
  it('swaps with the neighbour and leaves the first option in place when moving up', async () => {
    await moveStatusOption(ws.id, ws.options['書類審査中'], 'up');
    expect((await options()).slice(0, 2).map((o) => o.label)).toEqual(['書類審査中', '未応募']);
    await moveStatusOption(ws.id, ws.options['書類審査中'], 'up');
    expect((await options())[0].label).toBe('書類審査中');
  });
});

describe('deleteStatusOption', () => {
  it('deletes an unused option', async () => {
    await expect(deleteStatusOption(ws.id, ws.options['内定辞退'], null)).resolves.toEqual({ ok: true });
    expect((await options()).some((o) => o.label === '内定辞退')).toBe(false);
  });

  it('requires a different target for an option in use, then reassigns with history', async () => {
    const apps = [await addApp('書類審査中', 1), await addApp('書類審査中', 1)];
    await expect(deleteStatusOption(ws.id, ws.options['書類審査中'], null)).resolves.toMatchObject({ error: t.reassignRequired });
    await expect(deleteStatusOption(ws.id, ws.options['書類審査中'], ws.options['書類審査中'])).resolves.toMatchObject({
      error: t.reassignRequired,
    });

    await expect(deleteStatusOption(ws.id, ws.options['書類審査中'], ws.options['一次面接'])).resolves.toEqual({ ok: true });
    for (const id of apps) {
      expect((await admin`select stage, status_option_id from applications where id = ${id}`)[0]).toEqual({
        stage: 2,
        status_option_id: ws.options['一次面接'],
      });
      expect(await admin`select from_label, to_label from status_changes where application_id = ${id}`).toEqual([
        { from_label: '書類審査中', to_label: '一次面接' },
      ]);
    }
  });

  it('refuses to delete the last option', async () => {
    const all = await options();
    for (const o of all.slice(1)) await deleteStatusOption(ws.id, o.id, null);
    await expect(deleteStatusOption(ws.id, all[0].id, null)).resolves.toMatchObject({ error: t.lastOne });
    expect(await options()).toHaveLength(1);
  });
});

describe('archived workspace', () => {
  it('rejects every change', async () => {
    await admin`update workspaces set archived_at = now() where id = ${ws.id}`;
    const readOnly = { ok: false, error: ja.workspace.archivedReadOnly };
    await expect(createStatusOption(ws.id, { label: 'y', stage: 1, color: 'gray' })).resolves.toMatchObject(readOnly);
    await expect(updateStatusOption(ws.id, ws.options['未応募'], { label: 'z', stage: 0, color: 'gray' })).resolves.toMatchObject(readOnly);
    await expect(moveStatusOption(ws.id, ws.options['書類審査中'], 'up')).resolves.toMatchObject(readOnly);
    await expect(deleteStatusOption(ws.id, ws.options['内定辞退'], null)).resolves.toMatchObject(readOnly);
  });
});
