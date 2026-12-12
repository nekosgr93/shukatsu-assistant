// 首頁「接下來的行程」的範圍與分組（純函式）。
import { addDaysLocal, localToUtc, utcToLocal } from './time';
import type { LocalDate } from './time';
import type { CalendarEvent } from './types';

export const HOME_DAYS = 14;

/** 從現在到 14 天後（含今天共 14 個日曆日）的 UTC 區間；查詢條件 ends_at > from and starts_at < to。 */
export function homeRange(now: string, today: LocalDate, tz: string): { from: string; to: string } {
  return { from: now, to: localToUtc(`${addDaysLocal(today, HOME_DAYS)}T00:00`, tz) };
}

export type DayGroup = { date: LocalDate; events: CalendarEvent[] };

/** 依開始時間的使用者時區日期分組；保持輸入順序，沒有行程的日子不產生。 */
export function groupByDay(events: CalendarEvent[], tz: string): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const e of events) {
    const date = utcToLocal(e.startsAt, tz).slice(0, 10);
    const last = groups[groups.length - 1];
    if (last && last.date === date) last.events.push(e);
    else groups.push({ date, events: [e] });
  }
  return groups;
}
