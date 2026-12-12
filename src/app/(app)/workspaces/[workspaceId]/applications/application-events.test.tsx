import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { CalendarEvent } from '@/lib/events/types';
import { ja } from '@/messages/ja';
import { ApplicationEvents } from './application-events';

afterEach(cleanup);

const NOW = Date.parse('2026-12-10T00:00:00Z');

const ev = (over: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'e1',
  kind: 'casual',
  applicationId: 'app1',
  company: 'A社',
  counterpart: '',
  startsAt: '2026-12-02T01:00:00.000Z', // 東京 10:00
  endsAt: '2026-12-02T01:30:00.000Z',
  format: null,
  location: '',
  note: '',
  ...over,
});

const future = ev({ id: 'e2', kind: 'first', startsAt: '2026-12-16T01:00:00.000Z', endsAt: '2026-12-16T02:00:00.000Z' });

const renderList = (events: CalendarEvent[]) =>
  render(<ApplicationEvents workspaceId="w" timezone="Asia/Tokyo" events={events} now={NOW} />);

describe('ApplicationEvents', () => {
  it('shows events in the given order with day, time range and kind', () => {
    renderList([ev(), future]);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain('12/2（水）');
    expect(items[0].textContent).toContain('10:00〜10:30');
    expect(items[0].textContent).toContain('カジュアル面談');
    expect(items[1].textContent).toContain('12/16（水）');
  });

  it('marks ended events as past', () => {
    renderList([ev(), future]);
    const items = screen.getAllByRole('listitem');
    expect(items[0].getAttribute('data-past')).toBe('true');
    expect(items[1].getAttribute('data-past')).toBeNull();
    expect(items[0].textContent).toContain(ja.applications.detail.ended);
    expect(items[1].textContent).not.toContain(ja.applications.detail.ended);
  });

  it('links each event to its calendar week', () => {
    renderList([ev(), future]);
    const links = screen.getAllByRole('link');
    expect(links[0].getAttribute('href')).toBe('/workspaces/w/calendar?view=week&date=2026-12-02');
    expect(links[1].getAttribute('href')).toBe('/workspaces/w/calendar?view=week&date=2026-12-16');
  });

  it('shows the empty message', () => {
    renderList([]);
    expect(screen.getByText(ja.applications.detail.noEvents)).toBeTruthy();
  });
});
