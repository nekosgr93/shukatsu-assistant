import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CalendarEvent } from '@/lib/events/types';
import { ja } from '@/messages/ja';
import { CalendarToolbar } from './calendar-toolbar';
import { MonthGrid } from './month-grid';
import { WeekGrid } from './week-grid';

afterEach(cleanup);

const t = ja.calendar;
const TZ = 'Asia/Tokyo';

const ev = (over: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'e1',
  kind: 'first',
  applicationId: 'app1',
  company: 'A社',
  counterpart: '',
  startsAt: '2026-12-09T01:00:00.000Z', // 東京 10:00
  endsAt: '2026-12-09T02:00:00.000Z',
  format: null,
  location: '',
  note: '',
  ...over,
});

function week(events: CalendarEvent[], readOnly = false) {
  const onSlotClick = vi.fn();
  const onEventClick = vi.fn();
  render(
    <WeekGrid
      date="2026-12-09"
      today="2026-12-08"
      timezone={TZ}
      events={events}
      readOnly={readOnly}
      onSlotClick={onSlotClick}
      onEventClick={onEventClick}
    />,
  );
  return { onSlotClick, onEventClick };
}

function month(events: CalendarEvent[], readOnly = false) {
  const onSlotClick = vi.fn();
  const onEventClick = vi.fn();
  render(
    <MonthGrid
      date="2026-12-09"
      today="2026-12-08"
      timezone={TZ}
      events={events}
      readOnly={readOnly}
      onSlotClick={onSlotClick}
      onEventClick={onEventClick}
    />,
  );
  return { onSlotClick, onEventClick };
}

describe('WeekGrid', () => {
  it('shows the seven days of the week', () => {
    week([]);
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toHaveLength(7);
    expect(headers[0]).toContain('12/7');
    expect(headers[6]).toContain('12/13');
  });

  it('colors Saturday and Sunday red', () => {
    week([]);
    const headers = screen.getAllByRole('columnheader');
    expect(headers.map((h) => h.className.includes('text-red-600'))).toEqual([false, false, false, false, false, true, true]);
  });

  it('shows events as "time company｜kind" and falls back to the counterpart', async () => {
    const { onEventClick } = week([
      ev(),
      ev({ id: 'e2', kind: 'agent', applicationId: null, company: null, counterpart: 'doda 山田さん', startsAt: '2026-12-10T05:00:00.000Z', endsAt: '2026-12-10T06:00:00.000Z' }),
      ev({ id: 'e3', kind: 'other', applicationId: null, company: null, startsAt: '2026-12-11T05:00:00.000Z', endsAt: '2026-12-11T06:00:00.000Z' }),
    ]);
    const chip = screen.getByRole('button', { name: '10:00 A社｜一次面接' });
    expect(screen.getByRole('button', { name: '14:00 doda 山田さん｜エージェント面談' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '14:00 その他' })).toBeTruthy();
    await userEvent.click(chip);
    expect(onEventClick).toHaveBeenCalledWith(expect.objectContaining({ id: 'e1' }), chip);
  });

  it('calls onSlotClick with the local time of the slot', async () => {
    const { onSlotClick } = week([]);
    await userEvent.click(screen.getByRole('button', { name: '12/9 10:30' }));
    expect(onSlotClick).toHaveBeenCalledWith('2026-12-09T10:30');
  });

  it('has no clickable slots when read-only', () => {
    week([], true);
    expect(screen.queryByRole('button', { name: '12/9 10:30' })).toBeNull();
  });

  it('draws an event crossing midnight on its start day only', () => {
    week([ev({ startsAt: '2026-12-09T14:00:00.000Z', endsAt: '2026-12-09T16:00:00.000Z' })]); // 23:00–翌 1:00
    const chip = screen.getByRole('button', { name: '23:00 A社｜一次面接' });
    expect(chip.style.top).toBe(`${(1380 / 30) * 24}px`);
    expect(chip.style.height).toBe(`${(60 / 30) * 24}px`);
  });
});

describe('MonthGrid', () => {
  it('shows three events per day and a link for the rest', () => {
    const many = Array.from({ length: 5 }, (_, i) =>
      ev({ id: `e${i}`, startsAt: `2026-12-09T0${i}:00:00.000Z`, endsAt: `2026-12-09T0${i}:30:00.000Z` }),
    );
    month(many);
    const cell = screen.getByRole('gridcell', { name: '12/9' });
    expect(within(cell).getAllByRole('button', { name: /A社｜一次面接/ })).toHaveLength(3);
    const more = within(cell).getByRole('link', { name: t.more(2) });
    expect(more.getAttribute('href')).toBe('?view=week&date=2026-12-09');
  });

  it('colors Saturday and Sunday red, lighter outside the month', () => {
    month([]);
    const headers = screen.getAllByRole('columnheader');
    expect(headers.map((h) => h.className.includes('text-red-600'))).toEqual([false, false, false, false, false, true, true]);
    const dayNumber = (cell: string, n: string) => within(screen.getByRole('gridcell', { name: cell })).getByText(n).className;
    expect(dayNumber('12/11', '11')).not.toContain('text-red');
    expect(dayNumber('12/12', '12')).toContain('text-red-600');
    expect(dayNumber('12/13', '13')).toContain('text-red-600');
    expect(dayNumber('1/2', '2')).toContain('text-red-300');
  });

  it('has 42 days starting on Monday', () => {
    month([]);
    const cells = screen.getAllByRole('gridcell');
    expect(cells).toHaveLength(42);
    expect(cells[0].getAttribute('aria-label')).toBe('11/30');
  });

  it('creates at 10:00 when clicking an empty day, but not when read-only', async () => {
    const { onSlotClick } = month([]);
    const cell = screen.getByRole('gridcell', { name: '12/9' });
    await userEvent.click(within(cell).getByRole('button', { name: t.addOn('12/9') }));
    expect(onSlotClick).toHaveBeenCalledWith('2026-12-09T10:00');
    cleanup();
    month([], true);
    expect(screen.queryByRole('button', { name: t.addOn('12/9') })).toBeNull();
  });
});

describe('CalendarToolbar', () => {
  it('links to the previous, next and today', () => {
    render(<CalendarToolbar view="week" date="2026-12-09" today="2026-12-01" />);
    expect(screen.getByRole('link', { name: t.next }).getAttribute('href')).toBe('?view=week&date=2026-12-16');
    expect(screen.getByRole('link', { name: t.prev }).getAttribute('href')).toBe('?view=week&date=2026-12-02');
    expect(screen.getByRole('link', { name: t.today }).getAttribute('href')).toBe('?view=week&date=2026-12-01');
    expect(screen.getByRole('link', { name: t.month }).getAttribute('href')).toBe('?view=month&date=2026-12-09');
    expect(screen.getByRole('heading').textContent).toBe('2026年12月7日〜13日');
  });

  it('shows the month title', () => {
    render(<CalendarToolbar view="month" date="2026-12-09" today="2026-12-01" />);
    expect(screen.getByRole('heading').textContent).toBe('2026年12月');
    expect(screen.getByRole('link', { name: t.next }).getAttribute('href')).toBe('?view=month&date=2027-01-09');
  });

  it('spans months and years in the week title', () => {
    render(<CalendarToolbar view="week" date="2026-12-30" today="2026-12-01" />);
    expect(screen.getByRole('heading').textContent).toBe('2026年12月28日〜2027年1月3日');
  });
});
