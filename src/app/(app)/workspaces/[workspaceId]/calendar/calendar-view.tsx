'use client';

import type { CalendarView as View, LocalDate, LocalDateTime } from '@/lib/events/time';
import type { ApplicationChoice, CalendarEvent } from '@/lib/events/types';
import { CalendarToolbar } from './calendar-toolbar';
import { MonthGrid } from './month-grid';
import { WeekGrid } from './week-grid';

export type CalendarViewProps = {
  workspaceId: string;
  readOnly: boolean;
  timezone: string;
  today: LocalDate;
  view: View;
  date: LocalDate;
  events: CalendarEvent[];
  applications: ApplicationChoice[];
};

/** 行事曆：工具列＋月檢視或週檢視。新增、編輯的狀態也在這裡管理。 */
export function CalendarView(props: CalendarViewProps) {
  const { readOnly, timezone, today, view, date, events } = props;

  const onSlotClick = (_start: LocalDateTime) => {};
  const onEventClick = (_event: CalendarEvent, _anchor: HTMLElement) => {};

  const Grid = view === 'month' ? MonthGrid : WeekGrid;
  return (
    <div className="space-y-4">
      <CalendarToolbar view={view} date={date} today={today} />
      <Grid
        key={`${view}-${date}`}
        date={date}
        today={today}
        timezone={timezone}
        events={events}
        readOnly={readOnly}
        onSlotClick={onSlotClick}
        onEventClick={onEventClick}
      />
    </div>
  );
}
