import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { CalendarEvent } from '@/lib/events/types';
import { ja } from '@/messages/ja';
import { UpcomingEvents } from './upcoming-events';

afterEach(cleanup);

const ev = (over: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'e1',
  kind: 'first',
  applicationId: 'app1',
  company: 'A社',
  counterpart: '',
  startsAt: '2026-12-11T05:00:00.000Z', // 東京 14:00
  endsAt: '2026-12-11T06:00:00.000Z',
  format: 'online',
  location: '',
  note: '',
  ...over,
});

const renderList = (events: CalendarEvent[]) =>
  render(<UpcomingEvents workspaceId="w" timezone="Asia/Tokyo" today="2026-12-11" events={events} />);

describe('UpcomingEvents', () => {
  it('groups events by day and shows time, title and format', () => {
    renderList([
      ev(),
      ev({ id: 'e2', kind: 'agent', company: null, counterpart: 'doda', format: null, startsAt: '2026-12-15T01:00:00.000Z', endsAt: '2026-12-15T02:00:00.000Z' }),
    ]);
    expect(screen.getByText(ja.home.title)).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['今日 12/11（金）', '12/15（火）']);
    expect(screen.getByText('14:00〜15:00')).toBeTruthy();
    expect(screen.getByText('A社｜一次面接')).toBeTruthy();
    expect(screen.getByText('オンライン')).toBeTruthy();
    expect(screen.queryByText('対面')).toBeNull();
    const second = screen.getAllByRole('listitem')[1];
    expect(within(second).queryByText(ja.events.formats.online)).toBeNull();
  });

  it('links each event to its calendar week', () => {
    renderList([ev()]);
    expect(screen.getByRole('link').getAttribute('href')).toBe('/workspaces/w/calendar?view=week&date=2026-12-11');
  });

  it('shows the empty state with a calendar link', () => {
    renderList([]);
    expect(screen.getByText(ja.home.empty)).toBeTruthy();
    expect(screen.getByRole('link', { name: ja.home.openCalendar }).getAttribute('href')).toBe('/workspaces/w/calendar');
  });
});
