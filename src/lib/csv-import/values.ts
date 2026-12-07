import type { Priority } from '@/lib/applications/constants';
import type { StatusOption } from '@/lib/applications/types';
import { ja } from '@/messages/ja';
import { cleanCell } from './cells';
import type { CsvTable, NewOptionDraft, PriorityMap, Stage, StatusMap, ValueCount } from './types';

const LABEL_MAX = 50;

// 依第一次出現的順序列出某欄的相異值（已 cleanCell，空白是 ''）
export function distinctValues(table: CsvTable, column: number): ValueCount[] {
  const counts = new Map<string, number>();
  for (const row of table.rows) {
    const v = cleanCell(row[column] ?? '', false);
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return [...counts].map(([value, count]) => ({ value, count }));
}

export function autoMapStatus(values: ValueCount[], options: StatusOption[]): StatusMap {
  const first = options.reduce<StatusOption | null>((a, o) => (a && a.sortOrder <= o.sortOrder ? a : o), null);
  const map: StatusMap = {};
  for (const { value } of values) {
    const hit = value === '' ? first : options.find((o) => o.label.trim() === value.trim());
    map[value] = hit ? { kind: 'existing', optionId: hit.id, stage: (hit.stage ?? 1) as Stage } : null;
  }
  return map;
}

const PRIORITY_WORDS: Record<string, Priority> = {
  高: 'high', high: 'high',
  中: 'normal', 普通: 'normal', normal: 'normal', medium: 'normal',
  低: 'low', low: 'low',
};

export function autoMapPriority(values: ValueCount[]): PriorityMap {
  const map: PriorityMap = {};
  for (const { value } of values) {
    map[value] = value === '' ? 'normal' : (PRIORITY_WORDS[value.toLowerCase()] ?? null);
  }
  return map;
}

export function newOptionProblems(drafts: NewOptionDraft[], options: StatusOption[]): string[] {
  const problems: string[] = [];
  const taken = new Set(options.map((o) => o.label.trim()));
  for (const d of drafts) {
    const label = d.label.trim();
    if (label === '') problems.push(ja.csvImport.labelRequired);
    else if ([...label].length > LABEL_MAX) problems.push(ja.csvImport.labelTooLong(LABEL_MAX));
    else if (taken.has(label)) problems.push(ja.csvImport.labelDuplicate(label));
    else taken.add(label);
  }
  return problems;
}
