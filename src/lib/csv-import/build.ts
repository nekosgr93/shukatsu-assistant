import { TEXT_LIMITS, type Priority } from '@/lib/applications/constants';
import type { ApplicationRow } from '@/lib/applications/types';
import { ja } from '@/messages/ja';
import { cleanCell, isHttpUrl, parseImportDate, splitJobCell } from './cells';
import { MAX_IMPORT_BYTES, PREVIEW_ROWS } from './constants';
import type {
  BuildInput, ImportPayload, ImportRow, ImportTarget, RowIssue, Stage,
} from './types';

type TextField = keyof typeof TEXT_LIMITS;

/** 來源名稱的上限（和 source_options.label 一致）。 */
const SOURCE_LABEL_MAX = 50;

class RowError extends Error {}

function normalizeCompany(s: string): string {
  return s.normalize('NFKC').toLowerCase().trim();
}

export function isDuplicate(row: ImportRow, existing: ApplicationRow[]): boolean {
  const company = normalizeCompany(row.company);
  return existing.some(
    (e) => normalizeCompany(e.company) === company && e.jobTitle === row.jobTitle && e.jobUrl === row.jobUrl,
  );
}

export function payloadTooLarge(p: ImportPayload): boolean {
  return new TextEncoder().encode(JSON.stringify(p)).length > MAX_IMPORT_BYTES;
}

export function buildImport(input: BuildInput) {
  const { table, columns, statusMap, priorityMap, newOptions, options, existing, includeDuplicates } = input;
  const col = (t: ImportTarget) => columns.indexOf(t);
  const errors: RowIssue[] = [];
  const rows: ImportRow[] = [];
  let duplicates = 0;

  const dateOf = (cells: string[], t: 'updatedOn' | 'appliedOn'): string | null => {
    const i = col(t);
    const r = parseImportDate(i < 0 ? '' : cleanCell(cells[i] ?? '', false));
    if (!r.ok) throw new RowError(ja.csvImport.invalidDate);
    return r.value;
  };

  const build = (cells: string[]): ImportRow => {
    const get = (t: ImportTarget) => {
      const i = col(t);
      return i < 0 ? '' : cleanCell(cells[i] ?? '', t === 'memo');
    };
    // splitJobCell 不會 trim，cleanCell 已先處理
    const job = splitJobCell(get('job'));
    const urlCell = get('jobUrl');
    const text: Record<TextField, string> = {
      company: get('company'),
      jobTitle: job.jobTitle,
      jobUrl: urlCell !== '' ? urlCell : job.jobUrl,
      industry: get('industry'),
      location: get('location'),
      salary: get('salary'),
      memo: get('memo'),
    };
    columns.forEach((t, i) => {
      if (t !== 'appendMemo') return;
      const v = cleanCell(cells[i] ?? '', true);
      if (v === '') return;
      text.memo += `${text.memo === '' ? '' : '\n'}${table.headers[i]}: ${v}`;
    });

    if (text.company === '') throw new RowError(ja.applications.companyRequired);
    for (const f of Object.keys(TEXT_LIMITS) as TextField[]) {
      // 用 UTF-16 長度，與 server 的 zod .max 一致
      if (text[f].length > TEXT_LIMITS[f]) {
        throw new RowError(ja.applications.tooLong(ja.applications.columns[f], TEXT_LIMITS[f]));
      }
    }
    if (text.jobUrl !== '' && !isHttpUrl(text.jobUrl)) throw new RowError(ja.applications.invalidUrl);
    const source = get('source');
    if (source.length > SOURCE_LABEL_MAX) throw new RowError(ja.statusOptions.labelTooLong);
    const updatedOn = dateOf(cells, 'updatedOn');
    const appliedOn = dateOf(cells, 'appliedOn');

    let priority: Priority = 'normal';
    if (col('priority') >= 0) {
      const p = priorityMap[get('priority')];
      if (!p) throw new Error('priority is not mapped');
      priority = p;
    }
    const choice = statusMap[get('status')];
    if (!choice) throw new Error('status is not mapped');
    let status: ImportRow['status'];
    let stage: Stage;
    if (choice.kind === 'existing') {
      const o = options.find((x) => x.id === choice.optionId);
      if (!o) throw new Error('unknown status option');
      status = { optionId: o.id };
      stage = (o.stage ?? choice.stage) as Stage;
    } else {
      const d = newOptions.find((x) => x.key === choice.key);
      if (!d) throw new Error('unknown new status option');
      status = { newKey: d.key };
      stage = d.stage;
    }
    return { ...text, source, priority, status, stage, updatedOn, appliedOn };
  };

  table.rows.forEach((cells, index) => {
    let row: ImportRow;
    try {
      row = build(cells);
    } catch (e) {
      if (e instanceof RowError) {
        errors.push({ line: index + 2, message: e.message });
        return;
      }
      throw e;
    }
    // duplicates 只計實際略過的列
    if (!includeDuplicates && isDuplicate(row, existing)) {
      duplicates += 1;
      return;
    }
    rows.push(row);
  });

  // 只送出實際有列用到的新選項
  const used = newOptions.filter((d) => rows.some((r) => 'newKey' in r.status && r.status.newKey === d.key));
  const payload: ImportPayload = { newOptions: used, rows };
  return { payload, preview: rows.slice(0, PREVIEW_ROWS), added: rows.length, duplicates, errors };
}
