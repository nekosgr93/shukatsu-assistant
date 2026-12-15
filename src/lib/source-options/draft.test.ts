import { describe, expect, it } from 'vitest';
import type { SourceOption } from '@/lib/applications/types';
import { removeOption } from '@/lib/status-options/draft';
import { isDirty, toDraft, toPayload } from './draft';

const opts: SourceOption[] = [
  { id: 'a', label: '自己応募', color: 'green', sortOrder: 10 },
  { id: 'b', label: 'LinkedIn', color: 'blue', sortOrder: 20 },
];

describe('source option draft', () => {
  it('toPayload trims, has no stage, omits ids of new rows and lists deletions', () => {
    const draft = [
      ...removeOption(toDraft(opts), 'a'),
      { rowKey: 'new-1', id: null, label: ' Wantedly ', color: 'gray', deleted: false },
    ];
    expect(toPayload(draft)).toEqual({
      options: [
        { id: 'b', label: 'LinkedIn', color: 'blue' },
        { label: 'Wantedly', color: 'gray' },
      ],
      deleteIds: ['a'],
    });
  });

  it('isDirty ignores surrounding whitespace only', () => {
    const draft = toDraft(opts).map((o) => (o.id === 'b' ? { ...o, label: ' LinkedIn ' } : o));
    expect(isDirty(draft, opts)).toBe(false);
    expect(isDirty(draft.map((o) => (o.id === 'b' ? { ...o, color: 'red' } : o)), opts)).toBe(true);
  });
});
