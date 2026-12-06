import { Sidebar } from '@/components/app-shell/sidebar';
import { WorkspaceSwitcher } from '@/components/app-shell/workspace-switcher';
import { getOwnedWorkspace, listWorkspaces } from '@/lib/workspaces/queries';
import { ja } from '@/messages/ja';

/** workspace 內頁面的外框：左側導覽＋封存橫幅。頂部橫條在上層的 (app)/layout.tsx。 */
export default async function WorkspaceLayout({ children, params }: LayoutProps<'/workspaces/[workspaceId]'>) {
  const { workspaceId } = await params;
  const [workspace, workspaces] = await Promise.all([getOwnedWorkspace(workspaceId), listWorkspaces()]);

  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <Sidebar
        workspaceId={workspace.id}
        switcher={<WorkspaceSwitcher key={workspace.id} current={workspace} workspaces={workspaces} />}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        {workspace.archived_at && (
          <p role="status" className="border-b border-amber-200 bg-amber-50 px-6 py-2 text-sm text-amber-900">
            {ja.workspace.archivedBanner}
          </p>
        )}
        <main className="flex-1 px-6 py-6">{children}</main>
      </div>
    </div>
  );
}
