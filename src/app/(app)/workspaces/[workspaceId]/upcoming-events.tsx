import Link from 'next/link';
import { groupByDay } from '@/lib/events/agenda';
import { calendarWeekHref, eventTitle, formatDayLabel, formatTimeRange } from '@/lib/events/format';
import { utcToLocal, type LocalDate } from '@/lib/events/time';
import type { CalendarEvent } from '@/lib/events/types';
import { ja } from '@/messages/ja';

/** 首頁的「未來 14 天」行程清單：依日期分組，每筆連到行事曆該週。 */
export function UpcomingEvents({
  workspaceId,
  timezone,
  today,
  events,
}: {
  workspaceId: string;
  timezone: string;
  today: LocalDate;
  events: CalendarEvent[];
}) {
  const t = ja.home;
  const groups = groupByDay(events, timezone);

  return (
    <section className="mt-4">
      <h2 className="text-base font-semibold">{t.title}</h2>
      {groups.length === 0 ? (
        <div className="mt-3 text-sm text-stone-500">
          <p>{t.empty}</p>
          <Link href={`/workspaces/${workspaceId}/calendar`} className="mt-1 inline-block text-blue-700 underline">
            {t.openCalendar}
          </Link>
        </div>
      ) : (
        <div className="mt-3 space-y-4">
          {groups.map((g) => (
            <div key={g.date}>
              <h3 className="text-sm font-medium text-stone-700">{formatDayLabel(g.date, today)}</h3>
              <ul className="mt-1 divide-y divide-stone-200 rounded-md border border-stone-200 bg-white">
                {g.events.map((e) => (
                  <li key={e.id}>
                    <Link
                      href={calendarWeekHref(workspaceId, e.startsAt, timezone)}
                      className="flex flex-wrap items-baseline gap-x-3 px-3 py-2 text-sm hover:bg-stone-50"
                    >
                      <span className="tabular-nums text-stone-600">
                        {formatTimeRange(utcToLocal(e.startsAt, timezone), utcToLocal(e.endsAt, timezone))}
                      </span>
                      <span className="font-medium text-stone-900">{eventTitle(e)}</span>
                      {e.format && <span className="text-stone-500">{ja.events.formats[e.format]}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
