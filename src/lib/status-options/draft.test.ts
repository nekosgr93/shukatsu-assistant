import { describe, expect, it } from 'vitest';
import type { StatusOption } from '@/lib/applications/types';
import { isDirty, moveOption, removeOption, restoreOption, toDraft, toPayload, type DraftOption } from './draft';

const opts: StatusOption[] = [
  { id: 'a', label: '未応募', stage: 0, color: 'gray', sortOrder: 10 },
  { id: 'b', label: '書類審査中', stage: 1, color: 'blue', sortOrder: 20 },
  { id: 'c', label: '選考辞退', stage: null, color: 'gray', sortOrder: 30 },
];
const added: DraftOption = { rowKey: 'new-1', id: null, label: 'カジュアル面談', stage: 1, color: 'yellow', deleted: false };
const edit = (d: DraftOption[], rowKey: string, patch: Partial<DraftOption>) =>
  d.map((o) => (o.rowKey === rowKey ? { ...o, ...patch } : o));

describe('toDraft / toPayload', () => {
  it('round-trips the original options and is not dirty', () => {
    expect(toPayload(toDraft(opts))).toEqual({
      options: opts.map(({ id, label, stage, color }) => ({ id, label, stage, color })),
      deleteIds: [],
    });
    expect(isDirty(toDraft(opts), opts)).toBe(false);
  });

  it('trims labels, and whitespace-only changes are not dirty', () => {
    const d = edit(toDraft(opts), 'b', { label: ' 書類選考 ' });
    expect(toPayload(d).options[1].label).toBe('書類選考');
    expect(isDirty(d, opts)).toBe(true);
    expect(isDirty(edit(toDraft(opts), 'b', { label: '書類審査中 ' }), opts)).toBe(false);
  });

  it('sends added options without an id key', () => {
    const p = toPayload([...toDraft(opts), added]);
    expect(p.options.at(-1)).toEqual({ label: 'カジュアル面談', stage: 1, color: 'yellow' });
    expect(p.options.at(-1)).not.toHaveProperty('id');
  });
});

describe('moveOption', () => {
  it('leaves the first option in place when moving up', () => {
    expect(moveOption(toDraft(opts), 'a', 'up').map((o) => o.rowKey)).toEqual(['a', 'b', 'c']);
    expect(moveOption(toDraft(opts), 'c', 'down').map((o) => o.rowKey)).toEqual(['a', 'b', 'c']);
  });

  it('swaps with the neighbour and becomes dirty', () => {
    const d = moveOption(toDraft(opts), 'b', 'up');
    expect(d.map((o) => o.rowKey)).toEqual(['b', 'a', 'c']);
    expect(isDirty(d, opts)).toBe(true);
  });
});

describe('removeOption / restoreOption', () => {
  it('drops an added option from the draft', () => {
    expect(removeOption([...toDraft(opts), added], 'new-1').map((o) => o.rowKey)).toEqual(['a', 'b', 'c']);
  });

  it('marks an existing option deleted, and restoring makes it clean again', () => {
    const d = removeOption(toDraft(opts), 'c');
    expect(d.find((o) => o.rowKey === 'c')?.deleted).toBe(true);
    expect(toPayload(d)).toEqual({
      options: opts.slice(0, 2).map(({ id, label, stage, color }) => ({ id, label, stage, color })),
      deleteIds: ['c'],
    });
    const back = restoreOption(d, 'c');
    expect(isDirty(back, opts)).toBe(false);
  });

  it('is clean again after adding, moving and deleting the same new option', () => {
    let d = [...toDraft(opts), added];
    d = moveOption(moveOption(moveOption(d, 'new-1', 'up'), 'new-1', 'up'), 'new-1', 'up');
    expect(d[0].rowKey).toBe('new-1');
    d = removeOption(d, 'new-1');
    expect(isDirty(d, opts)).toBe(false);
  });

  it('does not mutate the input array', () => {
    const d = toDraft(opts);
    removeOption(d, 'c');
    moveOption(d, 'b', 'up');
    expect(d.map((o) => [o.rowKey, o.deleted])).toEqual([
      ['a', false],
      ['b', false],
      ['c', false],
    ]);
  });
});
