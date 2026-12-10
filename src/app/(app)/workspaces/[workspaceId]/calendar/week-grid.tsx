'use client';

import { useEffect, useRef } from 'react';
import { layoutDay, placeInDay } from '@/lib/events/layout';
import { isWeekend, utcToLocal, weekDays, type LocalDate, type LocalDateTime } from '@/lib/events/time';
import type { CalendarEvent } from '@/lib/events/types';
import { ja } from '@/messages/ja';
import { KIND_COLORS, eventTitle } from './event-chip';

const SLOT_PX = 24; // 30 分鐘一格的高度
const SLOTS = Array.from({ length: 48 }, (_, i) => i * 30);
const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const md = (day: LocalDate) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;

export type GridProps = {
  date: LocalDate;
  today: LocalDate;
  timezone: string;
  events: CalendarEvent[];
  readOnly: boolean;
  onSlotClick: (start: LocalDateTime) => void;
  onEventClick: (event: CalendarEvent, anchor: HTMLElement) => void;
};

/** 週檢視：7 欄 × 48 格（30 分鐘）。行程畫在開始那天，重疊的並排。 */
export function WeekGrid({ date, today, timezone, events, readOnly, onSlotClick, onEventClick }: GridProps) {
  const days = weekDays(date);
  const scroller = useRef<HTMLDivElement>(null);

  // 一開始捲到 8:00 附近
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 16 * SLOT_PX;
  }, []);

  const placed = events.map((e) => {
    const start = utcToLocal(e.startsAt, timezone);
    return { event: e, start, ...placeInDay(start, utcToLocal(e.endsAt, timezone)) };
  });

  return (
    <div role="grid" className="rounded-lg border border-stone-200 bg-white">
      <div role="row" className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] border-b border-stone-200">
        <span />
        {days.map((day, i) => (
          <div
            key={day}
            role="columnheader"
            className={`py-2 text-center text-sm ${isWeekend(day) ? 'text-red-600' : day === today ? 'text-stone-900' : 'text-stone-600'} ${day === today ? 'font-semibold' : ''}`}
          >
            {ja.calendar.weekdays[i]} <span className={day === today ? 'rounded-full bg-stone-900 px-1.5 text-white' : ''}>{md(day)}</span>
          </div>
        ))}
      </div>
      <div ref={scroller} className="max-h-[70vh] overflow-y-auto">
        <div className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]">
          <div>
            {SLOTS.map((min) => (
              <div key={min} style={{ height: SLOT_PX }} className="pr-2 text-right text-xs text-stone-400">
                {min % 60 === 0 && min > 0 ? hhmm(min) : ''}
              </div>
            ))}
          </div>
          {days.map((day) => {
            const dayEvents = placed.filter((p) => p.day === day);
            const cols = layoutDay(dayEvents.map((p) => ({ id: p.event.id, startMin: p.startMin, endMin: p.endMin })));
            return (
              <div key={day} role="gridcell" aria-label={md(day)} className={`relative border-l border-stone-200 ${day === today ? 'bg-stone-50' : ''}`}>
                {SLOTS.map((min) =>
                  readOnly ? (
                    <div key={min} style={{ height: SLOT_PX }} className={min % 60 === 0 ? 'border-t border-stone-100' : ''} />
                  ) : (
                    <button
                      key={min}
                      type="button"
                      aria-label={`${md(day)} ${hhmm(min)}`}
                      onClick={() => onSlotClick(`${day}T${hhmm(min)}`)}
                      style={{ height: SLOT_PX }}
                      className={`block w-full hover:bg-stone-100 ${min % 60 === 0 ? 'border-t border-stone-100' : ''}`}
                    />
                  ),
                )}
                {dayEvents.map(({ event, start, startMin, endMin }) => {
                  const { col, cols: n } = cols.get(event.id)!;
                  const title = eventTitle(event);
                  const time = start.slice(11, 16);
                  return (
                    <button
                      key={event.id}
                      type="button"
                      aria-label={`${time} ${title}`}
                      onClick={(e) => onEventClick(event, e.currentTarget)}
                      style={{
                        top: `${(startMin / 30) * SLOT_PX}px`,
                        height: `${Math.max(((endMin - startMin) / 30) * SLOT_PX, 20)}px`,
                        left: `${(col / n) * 100}%`,
                        width: `${100 / n}%`,
                      }}
                      className={`absolute overflow-hidden rounded border-l-4 px-1 text-left text-xs leading-tight shadow-sm ${KIND_COLORS[event.kind]}`}
                    >
                      <span className="block truncate font-medium">{title}</span>
                      <span className="block truncate">{time}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
