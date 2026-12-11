import { describe, expect, it } from 'vitest';
import { eventTitle, formatRange } from './format';

describe('eventTitle', () => {
  it('uses the company, then the counterpart, then only the kind', () => {
    expect(eventTitle({ company: 'A社', counterpart: 'doda', kind: 'first' })).toBe('A社｜一次面接');
    expect(eventTitle({ company: null, counterpart: 'doda', kind: 'agent' })).toBe('doda｜エージェント面談');
    expect(eventTitle({ company: null, counterpart: '', kind: 'other' })).toBe('その他');
  });
});

describe('formatRange', () => {
  it('shows the date once on the same day', () => {
    expect(formatRange('2026-12-09T10:00', '2026-12-09T11:30')).toBe('12/9 10:00〜11:30');
  });

  it('shows both dates across midnight', () => {
    expect(formatRange('2026-12-31T23:00', '2027-01-01T01:00')).toBe('12/31 23:00〜1/1 01:00');
  });
});
