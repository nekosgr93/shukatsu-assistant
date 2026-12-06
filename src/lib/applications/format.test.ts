import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatDay, parseTimestamp, toLocalDate } from './format';

describe('format', () => {
  it('parses Postgres timestamptz text', () => {
    expect(parseTimestamp('2026-12-06 07:58:59.768+00').getTime()).toBe(Date.UTC(2026, 11, 6, 7, 58, 59, 768));
    expect(parseTimestamp('2026-12-06T07:58:59.768Z').getTime()).toBe(Date.UTC(2026, 11, 6, 7, 58, 59, 768));
  });

  it('formats in the given time zone, crossing midnight', () => {
    expect(formatDate('2026-12-06 15:30:00+00', 'Asia/Tokyo')).toBe('2026/12/07');
    expect(formatDate('2026-12-06 15:30:00+00', 'UTC')).toBe('2026/12/06');
    expect(toLocalDate('2026-12-06 15:30:00+00', 'Asia/Tokyo')).toBe('2026-12-07');
    expect(formatDateTime('2026-12-06 07:58:59+00', 'Asia/Tokyo')).toBe('2026/12/06 16:58');
  });

  it('formats date-only values', () => {
    expect(formatDay('2026-09-12')).toBe('2026/09/12');
    expect(formatDay(null)).toBe('');
  });
});
