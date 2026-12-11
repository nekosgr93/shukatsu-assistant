import { loadHomePage } from '@/lib/events/queries';
import { ja } from '@/messages/ja';
import { UpcomingEvents } from './upcoming-events';

/** workspace 首頁：未來 14 天的行程。 */
export default async function WorkspaceHomePage({ params }: PageProps<'/workspaces/[workspaceId]'>) {
  const { workspaceId } = await params;
  const page = await loadHomePage(workspaceId);

  return (
    <div>
      <h1 className="text-xl font-semibold">{ja.nav.home}</h1>
      <UpcomingEvents workspaceId={page.workspace.id} timezone={page.timezone} today={page.today} events={page.events} />
    </div>
  );
}
