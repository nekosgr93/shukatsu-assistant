import { loadCalendarPage } from '@/lib/events/queries';
import { ja } from '@/messages/ja';
import { CalendarView } from './calendar-view';

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** 行事曆：網址的 ?view=&date= 決定顯示範圍，資料在 server 讀好。 */
export default async function CalendarPage({ params, searchParams }: PageProps<'/workspaces/[workspaceId]/calendar'>) {
  const { workspaceId } = await params;
  const sp = await searchParams;
  const page = await loadCalendarPage(workspaceId, { view: first(sp.view), date: first(sp.date) });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{ja.nav.calendar}</h1>
      <CalendarView
        workspaceId={page.workspace.id}
        readOnly={Boolean(page.workspace.archivedAt)}
        timezone={page.timezone}
        today={page.today}
        view={page.view}
        date={page.date}
        events={page.events}
        applications={page.applications}
      />
    </div>
  );
}
