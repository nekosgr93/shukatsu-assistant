import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  changeStatus,
  createApplication,
  deleteApplications,
  fetchApplicationDetail,
  setPriority,
  updateApplication,
} from '@/lib/applications/actions';
import { todayIn } from '@/lib/workspaces/queries';
import { ja } from '@/messages/ja';
import { admin, closeAdmin, makeWorkspace } from '../helpers/db';
import { actAs, createTestUser, deleteTestUser, type TestUser } from '../helpers/users';

const t = ja.applications;
let U: TestUser;
let ws: Awaited<ReturnType<typeof makeWorkspace>>;
let today: string;

beforeAll(async () => {
  U = await createTestUser('apps');
  actAs(U);
  const [p] = await admin`select timezone from profiles where user_id = ${U.id}`;
  today = todayIn(p.timezone);
});
beforeEach(async () => {
  ws = await makeWorkspace(U);
});
afterAll(async () => {
  actAs(null);
  await deleteTestUser(U);
  await closeAdmin();
});

const create = async (company = 'Acme') => {
  const res = await createApplication(ws.id, { company });
  if (!res.ok || !res.row) throw new Error(JSON.stringify(res));
  return res.row;
};
const history = (id: string) =>
  admin`select from_label, to_label from status_changes where application_id = ${id} order by changed_at, id`;
const stored = async (id: string) =>
  (await admin`select stage, status_option_id, applied_on::text, priority from applications where id = ${id}`)[0];

describe('createApplication', () => {
  it('trims the company, uses the first option, stage 0, and writes no history', async () => {
    const row = await create('  Acme  ');
    expect(row).toMatchObject({ company: 'Acme', statusOptionId: ws.options['未応募'], stage: 0, appliedOn: null });
    expect(await history(row.id)).toEqual([]);
  });

  it('rejects a blank company', async () => {
    await expect(createApplication(ws.id, { company: '  ' })).resolves.toMatchObject({ ok: false, error: t.companyRequired });
  });

  it('creates with every field and the chosen status, without history', async () => {
    const res = await createApplication(ws.id, {
      company: 'B社',
      jobTitle: 'エンジニア',
      industry: 'SaaS',
      priority: 'high',
      memo: 'm',
      jobUrl: 'https://example.com/job',
      location: '東京',
      salary: '800万',
      sourceOptionId: ws.sources['自己応募'],
      statusOptionId: ws.options['一次面接'],
    });
    expect(res).toMatchObject({
      ok: true,
      row: {
        company: 'B社',
        jobTitle: 'エンジニア',
        industry: 'SaaS',
        priority: 'high',
        memo: 'm',
        jobUrl: 'https://example.com/job',
        location: '東京',
        salary: '800万',
        sourceOptionId: ws.sources['自己応募'],
        statusOptionId: ws.options['一次面接'],
        stage: 2,
        appliedOn: today,
      },
    });
    expect(await history(res.row!.id)).toEqual([]);
  });

  it('keeps a given appliedOn even when stage >= 1', async () => {
    const res = await createApplication(ws.id, { company: 'C社', statusOptionId: ws.options['応募完了'], appliedOn: '2026-11-01' });
    expect(res.row).toMatchObject({ stage: 1, appliedOn: '2026-11-01' });
  });

  it('uses stage 0 and no appliedOn for a status with null stage', async () => {
    const res = await createApplication(ws.id, { company: 'D社', statusOptionId: ws.options['選考辞退'] });
    expect(res.row).toMatchObject({ statusOptionId: ws.options['選考辞退'], stage: 0, appliedOn: null });
  });

  it('rejects a status or source of another workspace and invalid fields', async () => {
    const other = await makeWorkspace(U, '別');
    await expect(createApplication(ws.id, { company: 'E社', statusOptionId: other.options['内定'] })).resolves.toEqual({
      ok: false,
      error: t.optionNotFound,
    });
    await expect(createApplication(ws.id, { company: 'E社', sourceOptionId: other.sources['自己応募'] })).resolves.toEqual({
      ok: false,
      error: t.optionNotFound,
    });
    await expect(createApplication(ws.id, { company: 'E社', jobUrl: 'javascript:alert(1)' })).resolves.toMatchObject({
      ok: false,
      error: t.invalidUrl,
    });
    const [{ n }] = await admin`select count(*)::int as n from applications where workspace_id = ${ws.id}`;
    expect(n).toBe(0);
  });
});

describe('updateApplication', () => {
  it('returns the updated row with a newer updatedAt', async () => {
    const row = await create();
    const res = await updateApplication(ws.id, row.id, { jobTitle: 'エンジニア', memo: 'a\nb', appliedOn: '2026-12-01' });
    expect(res.ok).toBe(true);
    expect(res.row).toMatchObject({ jobTitle: 'エンジニア', memo: 'a\nb', appliedOn: '2026-12-01' });
    expect(new Date(res.row!.updatedAt.replace(' ', 'T').replace(/\+00$/, 'Z')).getTime()).toBeGreaterThanOrEqual(
      new Date(row.updatedAt.replace(' ', 'T').replace(/\+00$/, 'Z')).getTime(),
    );
  });

  it('rejects javascript: URLs, blank company and over-long fields', async () => {
    const row = await create();
    await expect(updateApplication(ws.id, row.id, { jobUrl: 'javascript:alert(1)' })).resolves.toMatchObject({ ok: false, error: t.invalidUrl });
    await expect(updateApplication(ws.id, row.id, { company: '   ' })).resolves.toMatchObject({ ok: false, error: t.companyRequired });
    await expect(updateApplication(ws.id, row.id, { jobTitle: 'x'.repeat(201) })).resolves.toMatchObject({ ok: false });
    const [r] = await admin`select job_url, company from applications where id = ${row.id}`;
    expect(r).toEqual({ job_url: '', company: 'Acme' });
  });
});

describe('updateApplication source', () => {
  it('sets and clears the source', async () => {
    const row = await create();
    await expect(updateApplication(ws.id, row.id, { sourceOptionId: ws.sources['自己応募'] })).resolves.toMatchObject({
      ok: true,
      row: { sourceOptionId: ws.sources['自己応募'] },
    });
    await expect(updateApplication(ws.id, row.id, { sourceOptionId: null })).resolves.toMatchObject({
      ok: true,
      row: { sourceOptionId: null },
    });
  });

  it('rejects a source of another workspace and a non-uuid', async () => {
    const row = await create();
    const other = await makeWorkspace(U, '別');
    await expect(updateApplication(ws.id, row.id, { sourceOptionId: other.sources['自己応募'] })).resolves.toEqual({
      ok: false,
      error: t.optionNotFound,
    });
    await expect(updateApplication(ws.id, row.id, { sourceOptionId: 'nope' })).resolves.toMatchObject({ ok: false });
    expect(await admin`select source_option_id from applications where id = ${row.id}`).toEqual([{ source_option_id: null }]);
  });
});

describe('changeStatus', () => {
  it('sets stage, fills 応募日 once, and records each change', async () => {
    const row = await create();
    await changeStatus(ws.id, [row.id], ws.options['応募完了']);
    expect(await stored(row.id)).toMatchObject({ stage: 1, applied_on: today });

    await changeStatus(ws.id, [row.id], ws.options['二次面接']);
    await changeStatus(ws.id, [row.id], ws.options['選考辞退']); // 沿用前一個階段
    expect(await stored(row.id)).toMatchObject({ stage: 2, status_option_id: ws.options['選考辞退'] });
    expect(await history(row.id)).toEqual([
      { from_label: '未応募', to_label: '応募完了' },
      { from_label: '応募完了', to_label: '二次面接' },
      { from_label: '二次面接', to_label: '選考辞退' },
    ]);
  });

  it('does not overwrite an existing 応募日 and does nothing when the option is unchanged', async () => {
    const row = await create();
    await updateApplication(ws.id, row.id, { appliedOn: '2026-01-02' });
    await changeStatus(ws.id, [row.id], ws.options['応募完了']);
    await changeStatus(ws.id, [row.id], ws.options['応募完了']);
    expect((await stored(row.id)).applied_on).toBe('2026-01-02');
    expect(await history(row.id)).toHaveLength(1);
  });

  it('rejects deleted options and options of another workspace', async () => {
    const row = await create();
    const other = await makeWorkspace(U, '別');
    await admin`delete from status_options where id = ${ws.options['内定辞退']}`;
    await expect(changeStatus(ws.id, [row.id], ws.options['内定辞退'])).resolves.toMatchObject({ ok: false, error: t.optionNotFound });
    await expect(changeStatus(ws.id, [row.id], other.options['内定'])).resolves.toMatchObject({ ok: false, error: t.optionNotFound });
    expect((await stored(row.id)).status_option_id).toBe(ws.options['未応募']);
  });
});

describe('batch operations', () => {
  it('changes status for each row with its own history record', async () => {
    const rows = [await create('A'), await create('B'), await create('C')];
    await changeStatus(ws.id, [rows[0].id], ws.options['一次面接']);
    const res = await changeStatus(ws.id, rows.map((r) => r.id), ws.options['選考辞退']);
    expect(res.ok && res.rows?.length).toBe(3);
    expect((await stored(rows[0].id)).stage).toBe(2);
    expect((await stored(rows[1].id)).stage).toBe(0);
    for (const r of rows) expect((await history(r.id)).at(-1)).toMatchObject({ to_label: '選考辞退' });
  });

  it('sets priority, validates input and the batch size', async () => {
    const rows = [await create('A'), await create('B')];
    const res = await setPriority(ws.id, rows.map((r) => r.id), 'high');
    expect(res.ok && res.rows?.every((r) => r.priority === 'high')).toBe(true);
    await expect(setPriority(ws.id, [rows[0].id], 'urgent' as never)).resolves.toMatchObject({ ok: false });
    await expect(changeStatus(ws.id, [], ws.options['内定'])).resolves.toMatchObject({ ok: false, error: t.nothingSelected });
    const tooMany = Array.from({ length: 501 }, () => crypto.randomUUID());
    await expect(setPriority(ws.id, tooMany, 'low')).resolves.toMatchObject({ ok: false, error: t.tooMany });
  });

  it('deletes applications together with their history', async () => {
    const row = await create();
    await changeStatus(ws.id, [row.id], ws.options['応募完了']);
    await expect(deleteApplications(ws.id, [row.id])).resolves.toEqual({ ok: true });
    const [{ n }] = await admin`select count(*)::int as n from status_changes where application_id = ${row.id}`;
    expect(n).toBe(0);
  });
});

describe('archived workspace', () => {
  it('rejects every write but still allows reading history', async () => {
    const row = await create();
    await changeStatus(ws.id, [row.id], ws.options['応募完了']);
    await admin`update workspaces set archived_at = now() where id = ${ws.id}`;
    const readOnly = { ok: false, error: ja.workspace.archivedReadOnly };

    await expect(createApplication(ws.id, { company: 'X' })).resolves.toMatchObject(readOnly);
    await expect(updateApplication(ws.id, row.id, { memo: 'x' })).resolves.toMatchObject(readOnly);
    await expect(changeStatus(ws.id, [row.id], ws.options['内定'])).resolves.toMatchObject(readOnly);
    await expect(setPriority(ws.id, [row.id], 'high')).resolves.toMatchObject(readOnly);
    await expect(deleteApplications(ws.id, [row.id])).resolves.toMatchObject(readOnly);
    expect((await fetchApplicationDetail(ws.id, row.id)).history).toHaveLength(1);
    expect(await stored(row.id)).toMatchObject({ stage: 1, priority: 'normal' });
  });
});
