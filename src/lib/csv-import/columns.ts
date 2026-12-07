import { ja } from '@/messages/ja';
import type { ColumnMapping, ImportTarget } from './types';

// 標題正規化：NFKC、小寫、去掉空白與 _
function normalizeHeader(h: string): string {
  return h.normalize('NFKC').toLowerCase().replace(/[\s_]/g, '');
}

const HEADER_WORDS: Partial<Record<ImportTarget, string[]>> = {
  company: ['会社', '会社名', '企業', '企業名', 'Company', '公司'],
  job: ['職種', 'ポジション', 'Position', 'Job', 'Title', '職位'],
  jobUrl: ['求人URL', 'URL', 'Link', 'リンク', '連結'],
  industry: ['業界', '業種', 'Industry', '產業'],
  priority: ['順位', '優先度', 'Priority'],
  status: ['進捗', 'ステータス', 'Status', '狀態'],
  memo: ['メモ', 'Memo', 'Note', 'Notes', '備註'],
  updatedOn: ['更新日', 'Updated', 'Last edited time', 'Last Edited'],
  appliedOn: ['応募日', 'Applied', 'Applied on'],
  location: ['勤務地', 'Location', '地點'],
  salary: ['年収', 'Salary', '薪資'],
  channel: ['応募経路', 'Channel', 'Source', '管道'],
};

const LOOKUP = new Map<string, ImportTarget>();
for (const [target, words] of Object.entries(HEADER_WORDS)) {
  for (const w of words) LOOKUP.set(normalizeHeader(w), target as ImportTarget);
}

export function autoMapColumns(headers: string[]): ColumnMapping {
  const used = new Set<ImportTarget>();
  return headers.map((h) => {
    const target = LOOKUP.get(normalizeHeader(h));
    if (!target || used.has(target)) return 'skip';
    used.add(target);
    return target;
  });
}

export function mappingProblems(m: ColumnMapping): string[] {
  const t = ja.csvImport.targets;
  const problems: string[] = [];
  if (!m.includes('company')) problems.push(ja.csvImport.missingTarget(t.company));
  if (!m.includes('status')) problems.push(ja.csvImport.missingTarget(t.status));
  const seen = new Set<ImportTarget>();
  const dup = new Set<ImportTarget>();
  for (const x of m) {
    if (x === 'appendMemo' || x === 'skip') continue;
    if (seen.has(x)) dup.add(x);
    seen.add(x);
  }
  for (const x of dup) problems.push(ja.csvImport.duplicateTarget(t[x]));
  return problems;
}
