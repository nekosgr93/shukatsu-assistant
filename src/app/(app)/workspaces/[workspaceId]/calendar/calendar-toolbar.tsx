import Link from 'next/link';
import { shiftDate, weekDays, type CalendarView, type LocalDate } from '@/lib/events/time';
import { ja } from '@/messages/ja';

const t = ja.calendar;

const href = (view: CalendarView, date: LocalDate) => `?view=${view}&date=${date}`;
const ymd = (d: LocalDate) => d.split('-').map(Number) as [number, number, number];

/** 期間標題：月是「2026年12月」，週是「2026年12月7日〜13日」（跨月、跨年時補上月、年）。 */
export function periodTitle(view: CalendarView, date: LocalDate): string {
  const [y, m] = ymd(date);
  if (view === 'month') return t.monthTitle(y, m);
  const days = weekDays(date);
  const [y1, m1, d1] = ymd(days[0]);
  const [y2, m2, d2] = ymd(days[6]);
  const end = y1 !== y2 ? t.dayTitle(y2, m2, d2) : m1 !== m2 ? `${m2}月${d2}日` : `${d2}日`;
  return `${t.dayTitle(y1, m1, d1)}〜${end}`;
}

const linkClass = 'rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-800 hover:bg-stone-100';

export function CalendarToolbar({ view, date, today }: { view: CalendarView; date: LocalDate; today: LocalDate }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link href={href(view, shiftDate(view, date, -1))} className={linkClass} aria-label={t.prev}>
        ‹
      </Link>
      <Link href={href(view, today)} className={linkClass}>
        {t.today}
      </Link>
      <Link href={href(view, shiftDate(view, date, 1))} className={linkClass} aria-label={t.next}>
        ›
      </Link>
      <h2 className="ml-2 text-base font-semibold">{periodTitle(view, date)}</h2>
      <nav aria-label={t.viewSwitch} className="ml-auto flex overflow-hidden rounded-md border border-stone-300">
        {(['month', 'week'] as const).map((v) => (
          <Link
            key={v}
            href={href(v, date)}
            aria-current={v === view ? 'page' : undefined}
            className={`px-3 py-1.5 text-sm ${v === view ? 'bg-stone-900 text-white' : 'bg-white text-stone-800 hover:bg-stone-100'}`}
          >
            {t[v]}
          </Link>
        ))}
      </nav>
    </div>
  );
}
