import type { ReactNode } from 'react';

/** 進捗、順位用的顏色（status_options.color 存這裡的鍵）。Tailwind 需要完整的 class 字串，所以逐一列出。 */
const COLORS = {
  gray: { pill: 'bg-stone-100 text-stone-700', dot: 'bg-stone-400' },
  blue: { pill: 'bg-blue-50 text-blue-800', dot: 'bg-blue-500' },
  red: { pill: 'bg-red-50 text-red-800', dot: 'bg-red-500' },
  purple: { pill: 'bg-purple-50 text-purple-800', dot: 'bg-purple-500' },
  orange: { pill: 'bg-orange-50 text-orange-800', dot: 'bg-orange-500' },
  green: { pill: 'bg-green-50 text-green-800', dot: 'bg-green-500' },
  yellow: { pill: 'bg-yellow-50 text-yellow-800', dot: 'bg-yellow-500' },
  pink: { pill: 'bg-pink-50 text-pink-800', dot: 'bg-pink-500' },
} as const;

export type BadgeColor = keyof typeof COLORS;
export const STATUS_COLORS = Object.keys(COLORS) as BadgeColor[];

/** 帶圓點的膠囊標籤。不認得的顏色用灰色。 */
export function Badge({ color, children }: { color: string; children: ReactNode }) {
  const c = COLORS[color as BadgeColor] ?? COLORS.gray;
  return (
    <span className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${c.pill}`}>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${c.dot}`} aria-hidden />
      <span className="truncate">{children}</span>
    </span>
  );
}
