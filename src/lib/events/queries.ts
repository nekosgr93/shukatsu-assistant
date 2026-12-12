import 'server-only';
import { and, asc, eq, gt, lt } from 'drizzle-orm';
import { withUser } from '@/lib/db';
import { applications, events } from '@/lib/db/schema';
import { getOwnedWorkspace, getProfile, todayIn, type Workspace } from '@/lib/workspaces/queries';
import { homeRange } from './agenda';
import { parseCalendarParams, toIso, utcToLocal, visibleRange, type CalendarView, type LocalDate } from './time';
import type { ApplicationChoice, CalendarEvent } from './types';

/** 行程的欄位（select 用，company 要 left join applications）。 */
export const eventColumns = {
  id: events.id,
  kind: events.kind,
  applicationId: events.applicationId,
  company: applications.company,
  counterpart: events.counterpart,
  startsAt: events.startsAt,
  endsAt: events.endsAt,
  format: events.format,
  location: events.location,
  note: events.note,
};

/** DB 的時間字串轉成 ISO。 */
export function toCalendarEvent(row: CalendarEvent): CalendarEvent {
  return { ...row, startsAt: toIso(row.startsAt), endsAt: toIso(row.endsAt) };
}

/** 行事曆頁的資料：畫面範圍內（有重疊就算）的行程，以及表單用的應募清單。 */
export async function loadCalendarPage(
  workspaceId: string,
  sp: { view?: string; date?: string },
): Promise<{
  workspace: Workspace;
  timezone: string;
  today: LocalDate;
  view: CalendarView;
  date: LocalDate;
  events: CalendarEvent[];
  applications: ApplicationChoice[];
}> {
  const [workspace, profile] = await Promise.all([getOwnedWorkspace(workspaceId), getProfile()]);
  const today = todayIn(profile.timezone);
  const { view, date } = parseCalendarParams(sp, today);
  const range = visibleRange(view, date, profile.timezone);

  const { rows, apps } = await withUser(async (tx) => {
    const rows = await tx
      .select(eventColumns)
      .from(events)
      .leftJoin(applications, eq(applications.id, events.applicationId))
      .where(and(eq(events.workspaceId, workspace.id), lt(events.startsAt, range.to), gt(events.endsAt, range.from)))
      .orderBy(asc(events.startsAt));
    const apps = await tx
      .select({ id: applications.id, company: applications.company, jobTitle: applications.jobTitle })
      .from(applications)
      .where(eq(applications.workspaceId, workspace.id))
      .orderBy(asc(applications.company));
    return { rows, apps };
  });

  return {
    workspace,
    timezone: profile.timezone,
    today,
    view,
    date,
    events: rows.map(toCalendarEvent),
    applications: apps,
  };
}

/** 首頁的資料：現在起 14 天內（含進行中）的行程。 */
export async function loadHomePage(workspaceId: string): Promise<{
  workspace: Workspace;
  timezone: string;
  today: LocalDate;
  events: CalendarEvent[];
}> {
  const [workspace, profile] = await Promise.all([getOwnedWorkspace(workspaceId), getProfile()]);
  // 只讀一次時鐘，today 由同一個 now 推出，避免跨午夜時兩者差一天
  const now = new Date().toISOString();
  const today = utcToLocal(now, profile.timezone).slice(0, 10);
  const range = homeRange(now, today, profile.timezone);

  const rows = await withUser((tx) =>
    tx
      .select(eventColumns)
      .from(events)
      .leftJoin(applications, eq(applications.id, events.applicationId))
      .where(and(eq(events.workspaceId, workspace.id), gt(events.endsAt, range.from), lt(events.startsAt, range.to)))
      .orderBy(asc(events.startsAt)),
  );

  return { workspace, timezone: profile.timezone, today, events: rows.map(toCalendarEvent) };
}
