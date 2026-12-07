import { describe, expect, it } from 'vitest';
import { cleanCell, parseImportDate, splitJobCell } from './cells';

describe('cleanCell', () => {
  it('trims non-breaking spaces and flattens single-line cells', () => {
    expect(cleanCell('\u00a0https://up.kinto-jp.com/\u00a0', false)).toBe('https://up.kinto-jp.com/');
    expect(cleanCell('Software Development Engineer –\nSystem Integration', false)).toBe(
      'Software Development Engineer – System Integration',
    );
    expect(cleanCell('a\nb', true)).toBe('a\nb');
  });
});

describe('parseImportDate', () => {
  it('parses supported dates', () => {
    expect(parseImportDate('2026/09/12')).toEqual({ ok: true, value: '2026-09-12' });
    expect(parseImportDate('2026-9-1')).toEqual({ ok: true, value: '2026-09-01' });
    expect(parseImportDate('September 12, 2026 3:00 PM')).toEqual({ ok: true, value: '2026-09-12' });
    expect(parseImportDate('2026/09/12 15:00')).toEqual({ ok: true, value: '2026-09-12' });
    expect(parseImportDate('Sep 2, 2026')).toEqual({ ok: true, value: '2026-09-02' });
    expect(parseImportDate('')).toEqual({ ok: true, value: null });
    expect(parseImportDate('2026/02/30')).toEqual({ ok: false });
    expect(parseImportDate('来週')).toEqual({ ok: false });
  });
});

describe('splitJobCell', () => {
  it('splits the job cell by URL', () => {
    expect(splitJobCell('https://herp.careers/v1/x/1')).toEqual({ jobTitle: '', jobUrl: 'https://herp.careers/v1/x/1' });
    expect(splitJobCell('Front-end Engineer')).toEqual({ jobTitle: 'Front-end Engineer', jobUrl: '' });
    expect(splitJobCell('javascript:alert(1)')).toEqual({ jobTitle: 'javascript:alert(1)', jobUrl: '' });
  });
});
