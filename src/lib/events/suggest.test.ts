import { describe, expect, it } from 'vitest';
import type { StatusOption } from '@/lib/applications/types';
import { DEFAULT_STATUS_OPTIONS } from '@/lib/workspaces/defaults';
import { suggestStatus } from './suggest';

const options: StatusOption[] = DEFAULT_STATUS_OPTIONS.map((o) => ({ ...o, id: o.label }));

describe('suggestStatus', () => {
  it('suggests the option named after the kind when it comes later', () => {
    expect(suggestStatus('first', '書類審査中', options)?.label).toBe('一次面接');
    expect(suggestStatus('second', '一次面接', options)?.label).toBe('二次面接');
    expect(suggestStatus('final', '二次面接', options)?.label).toBe('最終面接');
  });

  it('does not suggest going back', () => {
    expect(suggestStatus('first', '二次面接', options)).toBeNull();
    expect(suggestStatus('first', '一次面接', options)).toBeNull();
    expect(suggestStatus('final', '内定', options)).toBeNull();
  });

  it('ignores kinds without a status', () => {
    for (const kind of ['casual', 'other', 'agent'] as const) {
      expect(suggestStatus(kind, '未応募', options)).toBeNull();
    }
  });

  it('falls back to the first option of the same stage', () => {
    const renamed = options.map((o) => (o.label === '一次面接' ? { ...o, label: '1次' } : o));
    expect(suggestStatus('first', '書類審査中', renamed)?.label).toBe('1次');
  });

  it('returns null when no option matches', () => {
    const none = options.filter((o) => o.stage !== 3);
    expect(suggestStatus('final', '書類審査中', none)).toBeNull();
  });
});
