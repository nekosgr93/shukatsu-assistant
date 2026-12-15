import { describe, expect, it } from 'vitest';
import { NO_SOURCE } from './constants';
import { DEFAULT_VIEW, type ViewState } from './schemas';
import type { ApplicationRow } from './types';
import { computeStats, filterRows, viewKey } from './view';

function row(over: Partial<ApplicationRow>): ApplicationRow {
  return {
    id: crypto.randomUUID(),
    company: '',
    jobTitle: '',
    industry: '',
    priority: 'normal',
    statusOptionId: 'opt-a',
    stage: 0,
    memo: '',
    jobUrl: '',
    appliedOn: null,
    location: '',
    salary: '',
    sourceOptionId: null,
    postingText: '',
    createdAt: '2026-12-01 00:00:00+00',
    updatedAt: '2026-12-01 00:00:00+00',
    ...over,
  };
}

describe('computeStats', () => {
  it('counts by reached stage with inclusion (phase_1 §4)', () => {
    const rows = [0, 1, 2, 2, 2, 3, 4].map((stage) => row({ stage }));
    expect(computeStats(rows)).toEqual({ total: 6, interview: 5, final: 2, offer: 1 });
  });

  it('is all zero for no rows', () => {
    expect(computeStats([])).toEqual({ total: 0, interview: 0, final: 0, offer: 0 });
  });
});

describe('filterRows', () => {
  const rows = [
    row({ company: 'Acme', statusOptionId: 'a', priority: 'high', industry: 'IT', stage: 1 }),
    row({ company: 'Beta', statusOptionId: 'b', priority: 'low', industry: 'IT', stage: 2, memo: 'Rust 歓迎' }),
    row({ company: 'Gamma', statusOptionId: 'b', priority: 'high', industry: '金融', stage: 3, jobTitle: 'Backend Engineer' }),
  ];
  const names = (f: Parameters<typeof filterRows>[1], q = '', tz = 'Asia/Tokyo') =>
    filterRows(rows, f, q, tz).map((r) => r.company);

  it('ORs values within a field and ANDs across fields', () => {
    expect(names({ statusOptionIds: ['a', 'b'] })).toEqual(['Acme', 'Beta', 'Gamma']);
    expect(names({ statusOptionIds: ['b'], priorities: ['high'] })).toEqual(['Gamma']);
    expect(names({ industries: ['IT'], priorities: ['high', 'low'] })).toEqual(['Acme', 'Beta']);
  });

  it('filters by source, including unset (未設定)', () => {
    const src = [
      row({ company: 'S1', sourceOptionId: 's1', priority: 'high' }),
      row({ company: 'S2', sourceOptionId: 's2', priority: 'high' }),
      row({ company: 'None', sourceOptionId: null, priority: 'low' }),
    ];
    const pick = (f: Parameters<typeof filterRows>[1]) => filterRows(src, f, '', 'Asia/Tokyo').map((r) => r.company);
    expect(pick({ sourceOptionIds: ['s1'] })).toEqual(['S1']);
    expect(pick({ sourceOptionIds: [NO_SOURCE] })).toEqual(['None']);
    expect(pick({ sourceOptionIds: ['s1', NO_SOURCE] })).toEqual(['S1', 'None']);
    expect(pick({ sourceOptionIds: ['s1', NO_SOURCE], priorities: ['low'] })).toEqual(['None']);
  });

  it('filters by minimum stage', () => {
    expect(names({ minStage: 2 })).toEqual(['Beta', 'Gamma']);
  });

  it('searches company, job title and memo case-insensitively', () => {
    expect(names({}, 'acme')).toEqual(['Acme']);
    expect(names({}, 'backend')).toEqual(['Gamma']);
    expect(names({}, 'rust')).toEqual(['Beta']);
    expect(names({}, '  ')).toEqual(['Acme', 'Beta', 'Gamma']);
  });

  it('compares updated date in the given time zone, inclusive on both ends', () => {
    const late = [row({ company: 'Late', updatedAt: '2026-12-06 15:30:00+00' })]; // 東京は 12/07
    const f = (from?: string, to?: string) =>
      filterRows(late, { updatedFrom: from, updatedTo: to }, '', 'Asia/Tokyo').length;
    expect(f('2026-12-07', '2026-12-07')).toBe(1);
    expect(f(undefined, '2026-12-06')).toBe(0);
    expect(filterRows(late, { updatedTo: '2026-12-06' }, '', 'UTC').length).toBe(1);
  });
});

describe('viewKey', () => {
  const base: ViewState = {
    filters: { priorities: ['high'] },
    sort: [],
    columns: { hidden: ['jobUrl', 'memo'], widths: {} },
  };

  it('ignores key order, empty arrays, undefined and hidden-column order', () => {
    const same: ViewState = {
      columns: { widths: {}, hidden: ['memo', 'jobUrl'] },
      sort: [],
      filters: { industries: [], minStage: undefined, priorities: ['high'] },
    };
    expect(viewKey(same)).toBe(viewKey(base));
  });

  it('differs when the sort differs', () => {
    expect(viewKey({ ...base, sort: [{ id: 'company', desc: false }] })).not.toBe(viewKey(base));
    expect(viewKey(DEFAULT_VIEW)).not.toBe(viewKey(base));
  });
});
