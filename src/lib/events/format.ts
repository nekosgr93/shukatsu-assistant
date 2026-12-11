// 行程的顯示文字（純函式）：畫面和 server 的錯誤訊息共用。
import { ja } from '@/messages/ja';
import type { LocalDateTime } from './time';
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
