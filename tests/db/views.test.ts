import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadApplicationsPage } from '@/lib/applications/queries';
import { parseViewState, type ViewState } from '@/lib/applications/schemas';
import { saveView } from '@/lib/applications/view-actions';
import { ja } from '@/messages/ja';
import { admin, closeAdmin, makeWorkspace } from '../helpers/db';
import { actAs, createTestUser, deleteTestUser, type TestUser } from '../helpers/users';

let U: TestUser;
let ws: Awaited<ReturnType<typeof makeWorkspace>>;

beforeAll(async () => {
  U = await createTestUser('views');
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

const view = (): ViewState => ({
  filters: { statusOptionIds: [ws.options['面接不合格']], minStage: 2 },
  sort: [{ id: 'status', desc: true }],
  columns: { hidden: ['memo'], widths: { company: 321 } },
});

describe('saveView', () => {
  it('inserts, then overwrites, and the page loads it back', async () => {
    await expect(saveView(ws.id, view())).resolves.toEqual({ ok: true });
    await expect(saveView(ws.id, { ...view(), sort: [] })).resolves.toEqual({ ok: true });
    const page = await loadApplicationsPage(ws.id);
    expect(page.view).toEqual({ ...view(), sort: [] });
  });

  it('rejects invalid values', async () => {
    const invalid = { ok: false, error: ja.applications.invalidView };
    await expect(saveView(ws.id, { ...view(), columns: { hidden: ['nope' as never], widths: {} } })).resolves.toMatchObject(invalid);
    await expect(saveView(ws.id, { ...view(), columns: { hidden: [], widths: { company: 59 } } })).resolves.toMatchObject(invalid);
  });

  it('is rejected in an archived workspace', async () => {
    await admin`update workspaces set archived_at = now() where id = ${ws.id}`;
    await expect(saveView(ws.id, view())).resolves.toMatchObject({ ok: false, error: ja.workspace.archivedReadOnly });
  });
});

describe('loading a broken saved view', () => {
  it('falls back instead of throwing', async () => {
    const raw = {
      filters: { statusOptionIds: ['00000000-0000-0000-0000-000000000000'], minStage: 9 },
      sort: 'garbage',
      columns: [1, 2],
    };
    await admin`insert into saved_views (workspace_id, filters, sort, columns)
      values (${ws.id}, ${admin.json(raw.filters)}, ${admin.json(raw.sort)}, ${admin.json(raw.columns)})`;
    const page = await loadApplicationsPage(ws.id);
    expect(page.view).toEqual(parseViewState(raw, Object.values(ws.options), Object.values(ws.sources)));
  });
});
