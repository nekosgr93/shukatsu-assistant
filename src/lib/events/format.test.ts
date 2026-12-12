import { describe, expect, it } from 'vitest';
import { calendarWeekHref, eventTitle, formatDayLabel, formatRange, formatTimeRange } from './format';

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

describe('formatDayLabel', () => {
  it('shows month/day and weekday', () => {
    expect(formatDayLabel('2026-12-15')).toBe('12/15（火）');
  });

  it('labels today and tomorrow only when today is given', () => {
    expect(formatDayLabel('2026-12-11', '2026-12-11')).toBe('今日 12/11（金）');
    expect(formatDayLabel('2026-12-12', '2026-12-11')).toBe('明日 12/12（土）');
    expect(formatDayLabel('2026-12-13', '2026-12-11')).toBe('12/13（日）');
    expect(formatDayLabel('2027-01-01', '2026-12-31')).toBe('明日 1/1（金）');
  });
});

describe('formatTimeRange', () => {
  it('shows only times on the same day', () => {
    expect(formatTimeRange('2026-12-11T14:00', '2026-12-11T15:00')).toBe('14:00〜15:00');
  });

  it('shows the end date across midnight', () => {
    expect(formatTimeRange('2026-12-11T23:00', '2026-12-12T01:00')).toBe('23:00〜12/12 01:00');
  });
});

describe('calendarWeekHref', () => {
  it('links to the week of the start date in the user timezone', () => {
    expect(calendarWeekHref('w1', '2026-12-11T15:30:00.000Z', 'Asia/Tokyo')).toBe(
      '/workspaces/w1/calendar?view=week&date=2026-12-12',
    );
  });
});
