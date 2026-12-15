import { constructTable, createColumnHelper } from '@tanstack/react-table';
import { storeReactivityBindings } from '@tanstack/table-core/store-reactivity-bindings';
import { describe, expect, it } from 'vitest';
import { appliedOnAccessor, features, sourceRankAccessor } from './table-features';

type Row = { company: string; appliedOn: string | null };
const data: Row[] = [
  { company: 'b社', appliedOn: '2026-12-03' },
  { company: 'B社', appliedOn: null },
  { company: 'item 10', appliedOn: '2026-12-01' },
  { company: 'a社', appliedOn: null },
  { company: 'item 2', appliedOn: '2026-12-02' },
];

function sorted(id: 'company' | 'appliedOn', desc: boolean) {
  const helper = createColumnHelper<typeof features, Row>();
  const columns = helper.columns([
    helper.accessor('company', { id: 'company' }),
    helper.accessor(appliedOnAccessor, { id: 'appliedOn', sortUndefined: 'last' }),
  ]);
  const table = constructTable({
    // 不經過 React 使用 constructTable 時，要自己提供 reactivity（useTable 內部會做這件事）
    features: { ...features, coreReactivityFeature: storeReactivityBindings() } as typeof features,
    columns,
    data,
    state: { sorting: [{ id, desc }] },
    onSortingChange: () => {},
  });
  return table.getSortedRowModel().rows.map((r) => (id === 'company' ? r.original.company : r.original.appliedOn));
}

describe('table sorting', () => {
  it('puts empty 応募日 last in both directions', () => {
    expect(sorted('appliedOn', false)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', null, null]);
    expect(sorted('appliedOn', true)).toEqual(['2026-12-03', '2026-12-02', '2026-12-01', null, null]);
  });

  it('sorts text case-insensitively with natural numbers', () => {
    const c = sorted('company', false);
    // 區分大小寫的排序會把大寫的 B社 排在 a社 前面
    expect(c.indexOf('a社')).toBeLessThan(c.indexOf('B社'));
    expect(c.indexOf('item 2')).toBeLessThan(c.indexOf('item 10'));
  });
});

describe('source sorting', () => {
  type SRow = { company: string; sourceOptionId: string | null };
  const rows: SRow[] = [
    { company: 'x', sourceOptionId: 'b' },
    { company: 'y', sourceOptionId: null },
    { company: 'z', sourceOptionId: 'a' },
  ];
  // 選項順序：a 在前、b 在後
  const order = new Map([['a', 0], ['b', 1]]);

  function sortedSources(desc: boolean) {
    const helper = createColumnHelper<typeof features, SRow>();
    const table = constructTable({
      features: { ...features, coreReactivityFeature: storeReactivityBindings() } as typeof features,
      columns: helper.columns([helper.accessor(sourceRankAccessor(order), { id: 'source', sortUndefined: 'last' })]),
      data: rows,
      state: { sorting: [{ id: 'source', desc }] },
      onSortingChange: () => {},
    });
    return table.getSortedRowModel().rows.map((r) => r.original.sourceOptionId);
  }

  it('sorts by option order and puts unset last in both directions', () => {
    expect(sortedSources(false)).toEqual(['a', 'b', null]);
    expect(sortedSources(true)).toEqual(['b', 'a', null]);
  });
});
