import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { importApplications } from '@/lib/csv-import/actions';
import type { ImportPayload, ImportRow } from '@/lib/csv-import/types';
import { ja } from '@/messages/ja';
import { admin, closeAdmin, makeWorkspace } from '../helpers/db';
import { actAs, createTestUser, deleteTestUser, type TestUser } from '../helpers/users';

let U: TestUser;
let ws: Awaited<ReturnType<typeof makeWorkspace>>;

beforeAll(async () => {
  U = await createTestUser('csvimport');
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

const row = (over: Partial<ImportRow> = {}): ImportRow => ({
  company: 'Acme',
  jobTitle: '',
  jobUrl: '',
  industry: '',
  priority: 'normal',
  status: { optionId: ws.options['未応募'] },
  stage: 0,
  memo: '',
  location: '',
  salary: '',
  source: '',
  updatedOn: null,
  appliedOn: null,
  ...over,
});
const payload = (over: Partial<ImportPayload> = {}): ImportPayload => ({ newOptions: [], rows: [row()], ...over });

const counts = async () => {
  const [a] = await admin`select count(*)::int as n from applications where workspace_id = ${ws.id}`;
  const [o] = await admin`select count(*)::int as n from status_options where workspace_id = ${ws.id}`;
  const [s] = await admin`select count(*)::int as n from source_options where workspace_id = ${ws.id}`;
  return { applications: a.n, options: o.n, sources: s.n };
};

describe('importApplications', () => {
  it('inserts rows, new options and one history record each', async () => {
    const res = await importApplications(
      ws.id,
      payload({
        newOptions: [{ key: 'n1', label: 'テスト不合格', stage: 1, color: 'gray' }],
        rows: [
          row({ company: 'A社', status: { optionId: ws.options['面接不合格'] }, stage: 0 }),
          row({ company: 'B社', status: { newKey: 'n1' }, stage: 3 }),
        ],
      }),
    );
    expect(res.ok).toBe(true);
    expect(res.rows!.map((r) => [r.company, r.stage])).toEqual([
      ['A社', 2],
      ['B社', 1],
    ]); // stage 以選項為準
    const [opt] = await admin`select label, stage, sort_order from status_options where workspace_id = ${ws.id} order by sort_order desc limit 1`;
    expect(opt).toMatchObject({ label: 'テスト不合格', stage: 1 });
    const [{ top }] = await admin`select max(sort_order) as top from status_options where workspace_id = ${ws.id} and label <> 'テスト不合格'`;
    expect(opt.sort_order).toBe(top + 10);
    expect(res.options!.at(-1)).toMatchObject({ label: 'テスト不合格', stage: 1, sortOrder: top + 10 });
    expect(res.options).toHaveLength(14);
    const h = await admin`
      select a.company, sc.from_label, sc.to_label from status_changes sc
      join applications a on a.id = sc.application_id
      where sc.application_id in ${admin(res.rows!.map((r) => r.id))} order by a.company`;
    expect(h).toEqual([
      { company: 'A社', from_label: null, to_label: '面接不合格' },
      { company: 'B社', from_label: null, to_label: 'テスト不合格' },
    ]);
  });

  it('matches existing sources by label and creates missing ones once', async () => {
    const res = await importApplications(
      ws.id,
      payload({
        rows: [
          row({ company: 'A社', source: '自己応募' }),
          row({ company: 'B社', source: 'Wantedly' }),
          row({ company: 'C社', source: 'Wantedly' }),
          row({ company: 'D社', source: '' }),
        ],
      }),
    );
    expect(res.ok).toBe(true);
    const srcs = await admin`select id, label, color, sort_order from source_options where workspace_id = ${ws.id} order by sort_order`;
    expect(srcs.map((o) => [o.label, o.color, o.sort_order])).toEqual([
      ['自己応募', 'green', 10],
      ['LinkedInヘッドハンター', 'blue', 20],
      ['Wantedly', 'gray', 30],
    ]);
    const wantedly = srcs[2].id;
    const apps = await admin`select company, source_option_id from applications where workspace_id = ${ws.id} order by company`;
    expect(apps).toEqual([
      { company: 'A社', source_option_id: ws.sources['自己応募'] },
      { company: 'B社', source_option_id: wantedly },
      { company: 'C社', source_option_id: wantedly },
      { company: 'D社', source_option_id: null },
    ]);
    expect(res.rows!.find((r) => r.company === 'B社')!.sourceOptionId).toBe(wantedly);
  });

  it('uses row.stage for an inherit option (stage null)', async () => {
    const res = await importApplications(
      ws.id,
      payload({ rows: [row({ status: { optionId: ws.options['選考辞退'] }, stage: 2 })] }),
    );
    expect(res.ok).toBe(true);
    expect(res.rows![0].stage).toBe(2);
    const [s] = await admin`select stage from applications where id = ${res.rows![0].id}`;
    expect(s.stage).toBe(2);
  });

  it('stores 更新日 as midnight in the user time zone, otherwise now', async () => {
    await admin`update profiles set timezone = 'Asia/Tokyo' where user_id = ${U.id}`;
    const res = await importApplications(
      ws.id,
      payload({ rows: [row({ company: 'A社', updatedOn: '2026-09-12' }), row({ company: 'B社', updatedOn: null })] }),
    );
    expect(res.ok).toBe(true);
    const [a, b] = res.rows!;
    const [ra] = await admin`select updated_at = '2026-09-11T15:00:00Z'::timestamptz as same, applied_on from applications where id = ${a.id}`;
    expect(ra.same).toBe(true);
    expect(ra.applied_on).toBeNull();
    const [rb] = await admin`select abs(extract(epoch from now() - updated_at)) as diff, applied_on from applications where id = ${b.id}`;
    expect(Number(rb.diff)).toBeLessThan(60);
    expect(rb.applied_on).toBeNull();
  });

  it('rejects options of another workspace and leaves nothing behind', async () => {
    const other = await makeWorkspace(U, '別');
    const before = await counts();
    const res = await importApplications(
      ws.id,
      payload({
        newOptions: [{ key: 'n1', label: '新しい進捗', stage: 1, color: 'blue' }],
        rows: [row({ status: { newKey: 'n1' } }), row({ status: { optionId: other.options['未応募'] } })],
      }),
    );
    expect(res).toEqual({ ok: false, error: ja.applications.optionNotFound });
    expect(await counts()).toEqual(before);
  });

  it('rejects a new option label that already exists (after trimming), writing nothing', async () => {
    const res = await importApplications(
      ws.id,
      payload({
        newOptions: [{ key: 'n1', label: ' 内定 ', stage: 4, color: 'green' }],
        rows: [row({ status: { newKey: 'n1' } })],
      }),
    );
    expect(res).toEqual({ ok: false, error: ja.statusOptions.duplicateLabel });
    expect((await counts()).applications).toBe(0);
    expect((await counts()).options).toBe(13);
  });

  it('rejects 301 rows and bad values', async () => {
    const many = await importApplications(ws.id, payload({ rows: Array.from({ length: 301 }, () => row()) }));
    expect(many).toEqual({ ok: false, error: ja.csvImport.tooManyRows(301) });
    const url = await importApplications(ws.id, payload({ rows: [row({ jobUrl: 'javascript:x' })] }));
    expect(url).toEqual({ ok: false, error: ja.applications.invalidUrl });
    const key = await importApplications(ws.id, payload({ rows: [row({ status: { newKey: 'nope' } })] }));
    expect(key).toEqual({ ok: false, error: ja.common.unexpectedError });
    const blank = await importApplications(ws.id, payload({ rows: [row({ company: '  ' })] }));
    expect(blank).toEqual({ ok: false, error: ja.applications.companyRequired });
    expect((await counts()).applications).toBe(0);
  });

  it('rolls back new options when a later write fails inside the transaction', async () => {
    // zod 會先擋下資料庫不接受的值，所以用測試專用的 trigger 讓應募的 insert 在新選項寫入之後才失敗
    await admin.unsafe(`
      create or replace function public.test_fail_csv_import() returns trigger language plpgsql as $$
      begin
        if new.company = '__rollback__' then raise exception 'forced failure'; end if;
        return new;
      end $$;
      create trigger test_fail_csv_import before insert on public.applications
        for each row execute function public.test_fail_csv_import();
    `);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const before = await counts();
      const res = await importApplications(
        ws.id,
        payload({
          newOptions: [{ key: 'n1', label: 'ロールバック確認', stage: 1, color: 'gray' }],
          rows: [row({ company: 'A社', status: { newKey: 'n1' }, source: 'ロールバック経路' }), row({ company: '__rollback__' })],
        }),
      );
      expect(res).toEqual({ ok: false, error: ja.common.unexpectedError });
      expect(await counts()).toEqual(before);
      const [h] = await admin`
        select count(*)::int as n from status_changes sc
        join applications a on a.id = sc.application_id where a.workspace_id = ${ws.id}`;
      expect(h.n).toBe(0);
    } finally {
      quiet.mockRestore();
      await admin.unsafe(`
        drop trigger if exists test_fail_csv_import on public.applications;
        drop function if exists public.test_fail_csv_import();
      `);
    }
  });

  it('is rejected in an archived workspace', async () => {
    await admin`update workspaces set archived_at = now() where id = ${ws.id}`;
    const res = await importApplications(ws.id, payload());
    expect(res).toEqual({ ok: false, error: ja.workspace.archivedReadOnly });
    expect((await counts()).applications).toBe(0);
  });
});
