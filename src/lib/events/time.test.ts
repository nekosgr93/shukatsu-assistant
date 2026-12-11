import { describe, expect, it } from 'vitest';
import {
  addDaysLocal,
  addMinutesLocal,
  isValidLocal,
  isWeekend,
  localToUtc,
  monthGrid,
  parseCalendarParams,
  shiftDate,
  utcToLocal,
  visibleRange,
  weekDays,
} from './time';

describe('localToUtc / utcToLocal', () => {
  it('converts Tokyo time', () => {
    expect(localToUtc('2026-12-09T10:00', 'Asia/Tokyo')).toBe('2026-12-09T01:00:00.000Z');
    expect(utcToLocal('2026-12-09T01:00:00.000Z', 'Asia/Tokyo')).toBe('2026-12-09T10:00');
  });

  it('handles the DST switch in New York', () => {
    // 2026-03-08 開始夏令時間
    expect(localToUtc('2026-03-08T12:00', 'America/New_York')).toBe('2026-03-08T16:00:00.000Z');
    expect(localToUtc('2026-03-07T12:00', 'America/New_York')).toBe('2026-03-07T17:00:00.000Z');
    expect(utcToLocal('2026-03-08T16:00:00.000Z', 'America/New_York')).toBe('2026-03-08T12:00');
  });

  it('accepts the DB format of timestamptz', () => {
    expect(utcToLocal('2026-12-09 01:00:00+00', 'Asia/Tokyo')).toBe('2026-12-09T10:00');
  });
});

describe('isValidLocal', () => {
  it('accepts a normal time', () => {
    expect(isValidLocal('2026-12-09T10:00', 'Asia/Tokyo')).toBe(true);
  });

  it('rejects times that do not exist', () => {
    expect(isValidLocal('2026-03-08T02:30', 'America/New_York')).toBe(false); // 夏令時間跳過的時段
    expect(isValidLocal('2026-02-30T10:00', 'Asia/Tokyo')).toBe(false);
    expect(isValidLocal('0026-12-09T10:00', 'Asia/Tokyo')).toBe(false);
    expect(isValidLocal('2101-01-01T10:00', 'Asia/Tokyo')).toBe(false);
  });
});

describe('addMinutesLocal', () => {
  it('crosses the year', () => {
    expect(addMinutesLocal('2026-12-31T23:30', 60)).toBe('2027-01-01T00:30');
  });
});

describe('addDaysLocal', () => {
  it('crosses the year and adds two weeks', () => {
    expect(addDaysLocal('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysLocal('2026-12-11', 14)).toBe('2026-12-25');
  });
});

describe('weekDays / monthGrid', () => {
  it('starts the week on Monday', () => {
    expect(weekDays('2026-12-09')).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
    ]);
    expect(weekDays('2026-12-13')[0]).toBe('2026-12-07');
  });

  it('builds a 6-week month grid', () => {
    const grid = monthGrid('2026-12-15');
    expect(grid).toHaveLength(42);
    expect(grid[0]).toBe('2026-11-30');
    expect(grid[41]).toBe('2027-01-10');
  });
});

describe('visibleRange', () => {
  it('returns the UTC range of the week and the month grid', () => {
    expect(visibleRange('week', '2026-12-09', 'Asia/Tokyo')).toEqual({
      from: '2026-12-06T15:00:00.000Z',
      to: '2026-12-13T15:00:00.000Z',
    });
    expect(visibleRange('month', '2026-12-09', 'Asia/Tokyo')).toEqual({
      from: '2026-11-29T15:00:00.000Z',
      to: '2027-01-10T15:00:00.000Z',
    });
  });

  it('uses the right offsets around DST', () => {
    // 2026-03-02〜03-09（NY）：開始是 EST（-5），結束是 EDT（-4）
    expect(visibleRange('week', '2026-03-04', 'America/New_York')).toEqual({
      from: '2026-03-02T05:00:00.000Z',
      to: '2026-03-09T04:00:00.000Z',
    });
  });
});

describe('isWeekend', () => {
  it('is true only on Saturday and Sunday', () => {
    expect(['2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14'].map(isWeekend)).toEqual([false, true, true, false]);
  });
});

describe('shiftDate', () => {
  it('moves by a week or a month', () => {
    expect(shiftDate('week', '2026-12-30', 1)).toBe('2027-01-06');
    expect(shiftDate('week', '2026-12-09', -1)).toBe('2026-12-02');
    expect(shiftDate('month', '2027-01-31', 1)).toBe('2027-02-28');
    expect(shiftDate('month', '2027-01-15', -1)).toBe('2026-12-15');
  });
});

describe('parseCalendarParams', () => {
  it('falls back to week and today for bad input', () => {
    expect(parseCalendarParams({ view: 'year', date: 'abc' }, '2026-12-09')).toEqual({ view: 'week', date: '2026-12-09' });
    expect(parseCalendarParams({ view: 'month', date: '2026-02-30' }, '2026-12-09')).toEqual({
      view: 'month',
      date: '2026-12-09',
    });
    expect(parseCalendarParams({}, '2026-12-09')).toEqual({ view: 'week', date: '2026-12-09' });
    expect(parseCalendarParams({ date: '0026-12-09' }, '2026-12-09')).toEqual({ view: 'week', date: '2026-12-09' });
  });

  it('keeps valid input', () => {
    expect(parseCalendarParams({ view: 'month', date: '2027-01-05' }, '2026-12-09')).toEqual({
      view: 'month',
      date: '2027-01-05',
    });
  });
});
