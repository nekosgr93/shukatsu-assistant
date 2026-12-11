import type { EventKind } from '@/lib/events/constants';

/** 種類的顏色。Tailwind 需要完整的 class 字串，所以逐一列出。 */
export const KIND_COLORS: Record<EventKind, string> = {
  casual: 'border-sky-500 bg-sky-50 text-sky-900',
  first: 'border-purple-500 bg-purple-50 text-purple-900',
  second: 'border-purple-500 bg-purple-50 text-purple-900',
  final: 'border-orange-500 bg-orange-50 text-orange-900',
  other: 'border-stone-400 bg-stone-100 text-stone-800',
  agent: 'border-teal-500 bg-teal-50 text-teal-900',
};
