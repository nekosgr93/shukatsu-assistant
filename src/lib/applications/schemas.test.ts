import { describe, expect, it } from 'vitest';
import { NO_SOURCE } from './constants';
import { applicationPatchSchema, DEFAULT_VIEW, parseViewState } from './schemas';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

describe('parseViewState', () => {
  it('returns the default view when nothing is saved', () => {
    expect(parseViewState(null, [A], [])).toEqual(DEFAULT_VIEW);
  });

  it('falls back per section when a section is broken', () => {
    const v = parseViewState(
      { filters: 'oops', sort: [{ id: 'company', desc: true }], columns: [1, 2] },
      [A],
      [],
    );
    expect(v.filters).toEqual({});
    expect(v.sort).toEqual([{ id: 'company', desc: true }]);
    expect(v.columns).toEqual(DEFAULT_VIEW.columns);

    const w = parseViewState({ filters: { minStage: 2 }, sort: 'garbage', columns: { hidden: ['memo'], widths: {} } }, [A], []);
    expect(w.filters).toEqual({ minStage: 2 });
    expect(w.sort).toEqual(DEFAULT_VIEW.sort);
    expect(w.columns.hidden).toEqual(['memo']);
  });

  it('drops status option ids that no longer exist', () => {
    expect(parseViewState({ filters: { statusOptionIds: [A, B] }, sort: [], columns: DEFAULT_VIEW.columns }, [A], []).filters).toEqual({
      statusOptionIds: [A],
    });
    expect(parseViewState({ filters: { statusOptionIds: [B] }, sort: [], columns: DEFAULT_VIEW.columns }, [A], []).filters).toEqual({});
  });

  it('drops source ids that no longer exist but keeps 未設定', () => {
    const parse = (ids: string[]) =>
      parseViewState({ filters: { sourceOptionIds: ids }, sort: [], columns: DEFAULT_VIEW.columns }, [], [A]).filters;
    expect(parse([B, NO_SOURCE])).toEqual({ sourceOptionIds: [NO_SOURCE] });
    expect(parse([A, B])).toEqual({ sourceOptionIds: [A] });
    expect(parse([B])).toEqual({});
  });
});

describe('applicationPatchSchema', () => {
  const ok = (v: unknown) => applicationPatchSchema.safeParse(v).success;

  it('only accepts http(s) job URLs or an empty string', () => {
    expect(ok({ jobUrl: 'javascript:alert(1)' })).toBe(false);
    expect(ok({ jobUrl: 'ftp://a.example' })).toBe(false);
    expect(ok({ jobUrl: '' })).toBe(true);
    expect(ok({ jobUrl: 'https://a.example/job' })).toBe(true);
  });

  it('rejects a blank company and unknown keys', () => {
    expect(ok({ company: '   ' })).toBe(false);
    expect(ok({ company: 'Acme' })).toBe(true);
    expect(ok({ stage: 4 })).toBe(false);
  });

  it('accepts a source id or null, nothing else', () => {
    expect(ok({ sourceOptionId: A })).toBe(true);
    expect(ok({ sourceOptionId: null })).toBe(true);
    expect(ok({ sourceOptionId: 'nope' })).toBe(false);
  });
});
