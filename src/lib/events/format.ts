// 行程的顯示文字（純函式）：畫面和 server 的錯誤訊息共用。
import { ja } from '@/messages/ja';
import { addDaysLocal, utcToLocal, weekdayIndex } from './time';
import type { LocalDate, LocalDateTime } from './time';
import type { CalendarEvent } from './types';

/** 「公司｜種類」：沒有連結應募時用相手；兩個都沒有就只顯示種類。 */
export function eventTitle(e: Pick<CalendarEvent, 'company' | 'counterpart' | 'kind'>): string {
  const name = e.company ?? e.counterpart;
  const kind = ja.events.kinds[e.kind];
  return name ? `${name}｜${kind}` : kind;
}

const md = (local: LocalDateTime) => `${Number(local.slice(5, 7))}/${Number(local.slice(8, 10))}`;
const hm = (local: LocalDateTime) => local.slice(11, 16);

/** 「12/9 10:00〜11:30」；跨日時兩邊都寫日期。 */
export function formatRange(start: LocalDateTime, end: LocalDateTime): string {
  const sameDay = start.slice(0, 10) === end.slice(0, 10);
  return `${md(start)} ${hm(start)}〜${sameDay ? '' : `${md(end)} `}${hm(end)}`;
}

/** 「12/15（月）」；給了 today 時，今天加「今日 」、明天加「明日 」。 */
export function formatDayLabel(date: LocalDate, today?: LocalDate): string {
  const base = `${md(date)}（${ja.calendar.weekdays[weekdayIndex(date)]}）`;
  if (!today) return base;
  if (date === today) return `${ja.home.today} ${base}`;
  if (date === addDaysLocal(today, 1)) return `${ja.home.tomorrow} ${base}`;
  return base;
}

/** 「14:00〜15:00」；跨日時結束寫「12/12 01:00」。 */
export function formatTimeRange(start: LocalDateTime, end: LocalDateTime): string {
  const sameDay = start.slice(0, 10) === end.slice(0, 10);
  return `${hm(start)}〜${sameDay ? '' : `${md(end)} `}${hm(end)}`;
}

/** 行事曆「週」檢視的連結，日期取使用者時區的開始日。 */
export function calendarWeekHref(workspaceId: string, startsAt: string, tz: string): string {
  return `/workspaces/${workspaceId}/calendar?view=week&date=${utcToLocal(startsAt, tz).slice(0, 10)}`;
}
