import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ApplicationRow, StatusOption } from '@/lib/applications/types';
import { DEFAULT_STATUS_OPTIONS } from '@/lib/workspaces/defaults';
import { ja } from '@/messages/ja';
import { buildImport, isDuplicate, payloadTooLarge } from './build';
import { autoMapColumns } from './columns';
import { decodeCsv, readCsv } from './read';
import type { BuildInput, CsvTable, ImportRow, NewOptionDraft } from './types';
import { autoMapPriority, autoMapStatus, distinctValues } from './values';

const options: StatusOption[] = DEFAULT_STATUS_OPTIONS.map((o, i) => ({ ...o, id: `id-${i}` }));
const id = (label: string) => options.find((o) => o.label === label)!.id;

const read = readCsv(decodeCsv(new Uint8Array(readFileSync(new URL('./__fixtures__/sample.csv', import.meta.url)))));
if (!read.ok) throw new Error(read.error);
const table = read.table;
const draft: NewOptionDraft = { key: 'n1', label: 'コーディングテスト不合格', stage: 1, color: 'gray' };

function input(): BuildInput {
  const columns = autoMapColumns(table.headers);
  const statusMap = autoMapStatus(distinctValues(table, columns.indexOf('status')), options);
  statusMap['応募完了'] = { kind: 'existing', optionId: id('書類審査中'), stage: 1 };
  statusMap['一次面落ち'] = { kind: 'existing', optionId: id('面接不合格'), stage: 2 };
  statusMap['まだ'] = { kind: 'existing', optionId: id('選考辞退'), stage: 1 };
  statusMap['書類審査OK'] = { kind: 'existing', optionId: id('書類審査中'), stage: 1 };
  statusMap['コーディングテスト不合格'] = { kind: 'new', key: 'n1' };
  const priorityMap = autoMapPriority(distinctValues(table, columns.indexOf('priority')));
  return { table, columns, statusMap, priorityMap, newOptions: [draft], options, existing: [], includeDuplicates: false };
}

function toApplicationRow(r: ImportRow, i: number): ApplicationRow {
  return {
    id: `e${i}`, company: r.company, jobTitle: r.jobTitle, industry: r.industry, priority: r.priority,
    statusOptionId: 'optionId' in r.status ? r.status.optionId : 'x', stage: r.stage, memo: r.memo,
    jobUrl: r.jobUrl, appliedOn: r.appliedOn, location: r.location, salary: r.salary, sourceOptionId: null,
    postingText: '', createdAt: '', updatedAt: '',
  };
}

const find = (rows: ImportRow[], company: string) => rows.find((x) => x.company === company)!;

describe('buildImport source', () => {
  const t2: CsvTable = {
    headers: ['会社', '進捗', '応募経路'],
    rows: [
      ['A社', '未応募', ' 自己応募 '],
      ['B社', '未応募', ''],
      ['C社', '未応募', 'x'.repeat(51)],
    ],
  };
  const build = () =>
    buildImport({
      table: t2,
      columns: autoMapColumns(t2.headers),
      statusMap: { 未応募: { kind: 'existing', optionId: id('未応募'), stage: 0 } },
      priorityMap: {},
      newOptions: [],
      options,
      existing: [],
      includeDuplicates: false,
    });

  it('trims the source and keeps blank as unset', () => {
    const rows = build().payload.rows;
    expect(find(rows, 'A社').source).toBe('自己応募');
    expect(find(rows, 'B社').source).toBe('');
  });

  it('reports a source over 50 characters as a row error', () => {
    const r = build();
    expect(r.errors).toEqual([{ line: 4, message: ja.statusOptions.labelTooLong }]);
    expect(r.payload.rows.map((x) => x.company)).toEqual(['A社', 'B社']);
  });
});

describe('buildImport', () => {
  it('builds rows from the fixture', () => {
    const r = buildImport(input());
    expect(r.errors).toEqual([{ line: 9, message: ja.applications.companyRequired }]);
    expect(r.added).toBe(11);
    const urlRow = r.payload.rows.find((x) => x.jobUrl.startsWith('https://'))!;
    expect(urlRow.jobTitle).toBe('');
    expect(r.payload.rows.some((x) => x.jobTitle.includes('\n'))).toBe(false);
    expect(find(r.payload.rows, '株式会社サンプルD').jobTitle).toBe('エンジニア (新卒)');
    expect(r.payload.rows.find((x) => x.industry.startsWith('https://example.com'))!.industry).toBe('https://example.com/');
    expect(r.payload.rows.filter((x) => x.updatedOn === null)).toHaveLength(1);
    expect(find(r.payload.rows, '株式会社サンプルA').updatedOn).toBe('2026-09-12');
    expect(r.payload.rows.every((x) => x.appliedOn === null)).toBe(true);
    expect(r.payload.newOptions).toHaveLength(1);
    expect(r.preview).toHaveLength(11);
  });
  it('uses the option stage, the chosen stage for inherit options, and the draft stage', () => {
    const rows = buildImport(input()).payload.rows;
    const c = find(rows, '株式会社サンプルC');
    expect(c.status).toEqual({ optionId: id('面接不合格') });
    expect(c.stage).toBe(2);
    const d = find(rows, '株式会社サンプルD');
    expect(d.status).toEqual({ optionId: id('選考辞退') });
    expect(d.stage).toBe(1);
    const f = find(rows, '株式会社サンプルF');
    expect(f.status).toEqual({ newKey: 'n1' });
    expect(f.stage).toBe(1);
  });
  it('a blank status cell maps to the first option instead of erroring', () => {
    const g = find(buildImport(input()).payload.rows, '株式会社サンプルG');
    expect(g.status).toEqual({ optionId: id('未応募') });
    expect(g.stage).toBe(0);
  });
  it('maps priority', () => {
    const rows = buildImport(input()).payload.rows;
    expect(find(rows, '株式会社サンプルA').priority).toBe('high');
    expect(find(rows, '株式会社サンプルC').priority).toBe('low');
    expect(find(rows, '株式会社サンプルD').priority).toBe('normal');
  });
  it('skips rows that already exist, unless includeDuplicates', () => {
    const first = buildImport(input());
    const existing = first.payload.rows.map(toApplicationRow);
    const again = buildImport({ ...input(), existing });
    expect(again.added).toBe(0);
    expect(again.duplicates).toBe(11);
    const kept = buildImport({ ...input(), existing, includeDuplicates: true });
    expect(kept.added).toBe(11);
    expect(kept.duplicates).toBe(0);
  });
  it('isDuplicate compares company loosely, title and url exactly', () => {
    const row = find(buildImport(input()).payload.rows, '株式会社サンプルA');
    const ex = toApplicationRow({ ...row, company: ' ｶﾌﾞｼｷｶﾞｲｼｬ' }, 0);
    expect(isDuplicate({ ...row, company: 'ＡＢＣ' }, [{ ...toApplicationRow(row, 0), company: 'abc ' }])).toBe(true);
    expect(isDuplicate(row, [{ ...toApplicationRow(row, 0), jobTitle: '別' }])).toBe(false);
    expect(isDuplicate(row, [ex])).toBe(false);
  });
  it('appends extra columns to memo as "header: value"', () => {
    const base = input();
    const columns = base.columns.map((c) => (c === 'industry' ? ('appendMemo' as const) : c));
    const rows = buildImport({ ...base, columns }).payload.rows;
    expect(find(rows, '株式会社サンプルA').memo).toBe('メモA\n業界: IT');
    expect(find(rows, '株式会社サンプルC').memo).toBe('業界: IT');
    expect(find(rows, '株式会社サンプルA').industry).toBe('');
  });
  it('a separate URL column wins over a URL in the job cell', () => {
    const t: CsvTable = { headers: ['会社', '職種', '求人URL', '進捗'], rows: [['A社', 'https://a.example', 'https://b.example', '']] };
    const columns = autoMapColumns(t.headers);
    const r = buildImport({
      ...input(), table: t, columns, statusMap: autoMapStatus(distinctValues(t, 3), options),
      priorityMap: { '': 'normal' }, newOptions: [],
    });
    expect(r.payload.rows[0]).toMatchObject({ jobUrl: 'https://b.example', jobTitle: '' });
  });
  it('reports over-long text and bad dates as row errors', () => {
    const t: CsvTable = {
      headers: ['会社', '更新日', '進捗'],
      rows: [['あ'.repeat(201), '', ''], ['B社', '来週', '']],
    };
    const r = buildImport({
      ...input(), table: t, columns: autoMapColumns(t.headers),
      statusMap: autoMapStatus(distinctValues(t, 2), options), priorityMap: { '': 'normal' }, newOptions: [],
    });
    expect(r.errors).toEqual([
      { line: 2, message: ja.applications.tooLong(ja.applications.columns.company, 200) },
      { line: 3, message: ja.csvImport.invalidDate },
    ]);
    expect(r.payload.rows).toHaveLength(0);
  });
  it('flags payloads over the size limit', () => {
    const big = { ...input() };
    const row = find(buildImport(big).payload.rows, '株式会社サンプルA');
    const rows = Array.from({ length: 300 }, () => ({ ...row, memo: 'あ'.repeat(5000) }));
    expect(payloadTooLarge({ newOptions: [], rows })).toBe(true);
    expect(payloadTooLarge(buildImport(big).payload)).toBe(false);
  });
  const buildTable = (t: CsvTable, newOptions: NewOptionDraft[] = [], statusMap?: BuildInput['statusMap']) =>
    buildImport({
      ...input(), table: t, columns: autoMapColumns(t.headers),
      statusMap: statusMap ?? autoMapStatus(distinctValues(t, t.headers.indexOf('進捗')), options),
      priorityMap: { '': 'normal' }, newOptions,
    });
  it('reports a non-http(s) value in the URL column as a row error', () => {
    const t: CsvTable = {
      headers: ['会社', '求人URL', '進捗'],
      rows: [['A社', 'www.example.co.jp', ''], ['B社', 'https://b.example', '']],
    };
    const r = buildTable(t);
    expect(r.errors).toEqual([{ line: 2, message: ja.applications.invalidUrl }]);
    expect(r.payload.rows.map((x) => x.company)).toEqual(['B社']);
  });
  it('measures length in UTF-16 units like the server', () => {
    // 絵文字は code point 1 個、UTF-16 は 2 個：2600 個で 5200 > 5000
    const t: CsvTable = { headers: ['会社', 'メモ', '進捗'], rows: [['A社', '😀'.repeat(2600), '']] };
    const r = buildTable(t);
    expect(r.errors).toEqual([{ line: 2, message: ja.applications.tooLong(ja.applications.columns.memo, 5000) }]);
    expect(r.payload.rows).toHaveLength(0);
  });
  it('drops new options that no imported row uses', () => {
    const t: CsvTable = { headers: ['会社', '進捗'], rows: [['', 'X'], ['B社', '']] };
    const statusMap = { ...autoMapStatus(distinctValues(t, 1), options), X: { kind: 'new' as const, key: 'n1' } };
    const r = buildTable(t, [draft], statusMap);
    expect(r.errors).toHaveLength(1);
    expect(r.payload.newOptions).toEqual([]);
    // 有被用到的仍保留
    const t2: CsvTable = { headers: ['会社', '進捗'], rows: [['A社', 'X']] };
    expect(buildTable(t2, [draft], statusMap).payload.newOptions).toEqual([draft]);
  });
});
