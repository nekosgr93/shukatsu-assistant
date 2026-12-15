// 列表的篩選、搜尋、統計（純函式，client 端使用）。
import type { ViewFilters, ViewState } from './schemas';
import type { ApplicationRow } from './types';
import { NO_SOURCE } from './constants';
import { toLocalDate } from './format';

export type Stats = { total: number; interview: number; final: number; offer: number };

/** phase_1.md 第 4 節：依目前的到達階段，用包含關係計算。 */
export function computeStats(rows: ApplicationRow[]): Stats {
  const s: Stats = { total: 0, interview: 0, final: 0, offer: 0 };
  for (const r of rows) {
    if (r.stage >= 1) s.total++;
    if (r.stage >= 2) s.interview++;
    if (r.stage >= 3) s.final++;
    if (r.stage === 4) s.offer++;
  }
  return s;
}

/** 同一欄位多值為 OR，不同欄位為 AND。更新日以使用者時區的日期比較，兩端都含。 */
export function filterRows(rows: ApplicationRow[], f: ViewFilters, search: string, timeZone: string): ApplicationRow[] {
  const statuses = f.statusOptionIds?.length ? new Set(f.statusOptionIds) : null;
  const priorities = f.priorities?.length ? new Set<string>(f.priorities) : null;
  const industries = f.industries?.length ? new Set(f.industries) : null;
  const sources = f.sourceOptionIds?.length ? new Set(f.sourceOptionIds) : null;
  const q = search.trim().toLowerCase();

  return rows.filter((r) => {
    if (statuses && !statuses.has(r.statusOptionId)) return false;
    if (priorities && !priorities.has(r.priority)) return false;
    if (industries && !industries.has(r.industry)) return false;
    if (sources && !sources.has(r.sourceOptionId ?? NO_SOURCE)) return false;
    if (f.minStage && r.stage < f.minStage) return false;
    if (f.updatedFrom || f.updatedTo) {
      const d = toLocalDate(r.updatedAt, timeZone);
      if (f.updatedFrom && d < f.updatedFrom) return false;
      if (f.updatedTo && d > f.updatedTo) return false;
    }
    if (q) {
      const hay = `${r.company}\n${r.jobTitle}\n${r.memo}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/** 比較用：鍵排序、去掉空陣列與 undefined，讓「內容相同」的檢視得到相同字串。 */
export function viewKey(v: ViewState): string {
  const norm = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(norm);
    if (x && typeof x === 'object') {
      return Object.fromEntries(
        Object.entries(x)
          .filter(([, val]) => val !== undefined && !(Array.isArray(val) && val.length === 0))
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([k, val]) => [k, norm(val)]),
      );
    }
    return x;
  };
  return JSON.stringify(norm({ ...v, columns: { ...v.columns, hidden: [...v.columns.hidden].sort() } }));
}
