import type { EventKind } from '@/lib/events/constants';
import type { CalendarEvent } from '@/lib/events/types';
import { ja } from '@/messages/ja';

/** 種類的顏色。Tailwind 需要完整的 class 字串，所以逐一列出。 */
export const KIND_COLORS: Record<EventKind, string> = {
  casual: 'border-sky-500 bg-sky-50 text-sky-900',
  first: 'border-purple-500 bg-purple-50 text-purple-900',
  second: 'border-purple-500 bg-purple-50 text-purple-900',
  final: 'border-orange-500 bg-orange-50 text-orange-900',
  other: 'border-stone-400 bg-stone-100 text-stone-800',
  agent: 'border-teal-500 bg-teal-50 text-teal-900',
};

/** 「公司｜種類」：沒有連結應募時用相手；兩個都沒有就只顯示種類。 */
export function eventTitle(e: Pick<CalendarEvent, 'company' | 'counterpart' | 'kind'>): string {
  const name = e.company ?? e.counterpart;
  const kind = ja.events.kinds[e.kind];
  return name ? `${name}｜${kind}` : kind;
}
