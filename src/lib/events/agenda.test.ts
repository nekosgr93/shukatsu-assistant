import { describe, expect, it } from 'vitest';
import { groupByDay, HOME_DAYS, homeRange } from './agenda';
import type { CalendarEvent } from './types';

const ev = (startsAt: string, endsAt: string): CalendarEvent => ({
  id: startsAt,
  kind: 'first',
  applicationId: null,
  company: null,
  counterpart: '',
  startsAt,
  endsAt,
  format: null,
  location: '',
  note: '',
});

describe('homeRange', () => {
  it('runs from now to 14 days after today at midnight in the user timezone', () => {
    expect(HOME_DAYS).toBe(14);
    expect(homeRange('2026-12-11T05:00:00.000Z', '2026-12-11', 'Asia/Tokyo')).toEqual({
      from: '2026-12-11T05:00:00.000Z',
      to: '2026-12-24T15:00:00.000Z',
    });
  });
});

describe('groupByDay', () => {
  const events = [
    ev('2026-12-10T23:30:00Z', '2026-12-11T00:30:00Z'),
    ev('2026-12-11T05:00:00Z', '2026-12-11T06:00:00Z'),
    ev('2026-12-11T14:30:00Z', '2026-12-11T16:30:00Z'),
    ev('2026-12-15T01:00:00Z', '2026-12-15T02:00:00Z'),
  ];

  it('groups by start date in the user timezone and skips empty days', () => {
    const groups = groupByDay(events, 'Asia/Tokyo');
    expect(groups.map((g) => g.date)).toEqual(['2026-12-11', '2026-12-15']);
    expect(groups[0].events).toEqual(events.slice(0, 3));
    expect(groups[1].events).toEqual([events[3]]);
  });

  it('groups differently in another timezone', () => {
    const groups = groupByDay(
      [ev('2026-12-11T04:30:00Z', '2026-12-11T05:00:00Z'), ev('2026-12-11T05:00:00Z', '2026-12-11T06:00:00Z')],
      'America/New_York',
    );
    expect(groups.map((g) => g.date)).toEqual(['2026-12-10', '2026-12-11']);
  });
});
