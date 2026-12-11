import Link from 'next/link';
import { calendarWeekHref, formatDayLabel, formatTimeRange } from '@/lib/events/format';
import { utcToLocal } from '@/lib/events/time';
import type { CalendarEvent } from '@/lib/events/types';
import { ja } from '@/messages/ja';

/** 詳細側欄的「予定」：這筆應募的行程（唯讀），已結束的淡色顯示，每筆連到行事曆該週。 */
export function ApplicationEvents({
  workspaceId,
  timezone,
  events,
  now,
}: {
  workspaceId: string;
  timezone: string;
  events: CalendarEvent[];
  now: number;
}) {
  if (events.length === 0) return <p className="text-xs text-stone-500">{ja.applications.detail.noEvents}</p>;

  return (
    <ul className="divide-y divide-stone-100 text-sm">
      {events.map((e) => {
        const past = Date.parse(e.endsAt) <= now;
        const start = utcToLocal(e.startsAt, timezone);
        return (
          <li key={e.id} data-past={past ? 'true' : undefined} className={past ? 'text-stone-500' : undefined}>
            <Link
              href={calendarWeekHref(workspaceId, e.startsAt, timezone)}
              className="flex flex-wrap items-baseline gap-x-3 py-1.5 hover:underline"
            >
              <span className="tabular-nums">{formatDayLabel(start.slice(0, 10))}</span>
              <span className="tabular-nums">{formatTimeRange(start, utcToLocal(e.endsAt, timezone))}</span>
              <span>{ja.events.kinds[e.kind]}</span>
              {past && <span className="sr-only">{ja.applications.detail.ended}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
