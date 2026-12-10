'use client';

import Link from 'next/link';
import { isWeekend, monthGrid, utcToLocal, type LocalDate } from '@/lib/events/time';
import type { CalendarEvent } from '@/lib/events/types';
import { ja } from '@/messages/ja';
import { eventTitle } from '@/lib/events/format';
import { KIND_COLORS } from './event-chip';
import type { GridProps } from './week-grid';

const t = ja.calendar;
const MAX_PER_DAY = 3;
const md = (day: LocalDate) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;

/** 月檢視：6 週 × 7 天。每天最多 3 筆，其餘顯示「他 N 件」連到那一週。 */
export function MonthGrid({ date, today, timezone, events, readOnly, onSlotClick, onEventClick }: GridProps) {
  const days = monthGrid(date);
  const month = date.slice(0, 7);

  const byDay = new Map<LocalDate, { event: CalendarEvent; time: string }[]>();
  for (const e of events) {
    const start = utcToLocal(e.startsAt, timezone);
    const list = byDay.get(start.slice(0, 10)) ?? [];
    list.push({ event: e, time: start.slice(11, 16) });
    byDay.set(start.slice(0, 10), list);
  }

  return (
    <div role="grid" className="rounded-lg border border-stone-200 bg-white">
      <div role="row" className="grid grid-cols-7 border-b border-stone-200">
        {t.weekdays.map((w, i) => (
          <div key={w} role="columnheader" className={`py-2 text-center text-sm ${i >= 5 ? 'text-red-600' : 'text-stone-600'}`}>
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day) => {
          const list = byDay.get(day) ?? [];
          const rest = list.length - MAX_PER_DAY;
          const inMonth = day.startsWith(month);
          // 土日是紅字；當月以外的日子淡一點。今天的白字圓圈優先。
          const numberColor = day === today ? '' : isWeekend(day) ? (inMonth ? 'text-red-600' : 'text-red-300') : '';
          return (
            <div
              key={day}
              role="gridcell"
              aria-label={md(day)}
              className={`relative min-h-28 border-b border-l border-stone-200 p-1 ${inMonth ? '' : 'bg-stone-50 text-stone-400'}`}
            >
              {!readOnly && (
                <button
                  type="button"
                  aria-label={t.addOn(md(day))}
                  onClick={() => onSlotClick(`${day}T10:00`)}
                  className="absolute inset-0 hover:bg-stone-50"
                />
              )}
              <div className="relative space-y-0.5">
                <span
                  className={`inline-block px-1 text-xs ${numberColor} ${day === today ? 'rounded-full bg-stone-900 font-semibold text-white' : ''}`}
                >
                  {Number(day.slice(8, 10))}
                </span>
                {list.slice(0, MAX_PER_DAY).map(({ event, time }) => (
                  <button
                    key={event.id}
                    type="button"
                    aria-label={`${time} ${eventTitle(event)}`}
                    onClick={(e) => onEventClick(event, e.currentTarget)}
                    className={`block w-full truncate rounded border-l-4 px-1 text-left text-xs ${KIND_COLORS[event.kind]}`}
                  >
                    {time} {eventTitle(event)}
                  </button>
                ))}
                {rest > 0 && (
                  <Link href={`?view=week&date=${day}`} className="block px-1 text-xs text-stone-600 hover:underline">
                    {t.more(rest)}
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
