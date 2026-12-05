import { Sidebar } from '@/components/app-shell/sidebar';
import { UserMenu } from '@/components/app-shell/user-menu';
import { WorkspaceSwitcher } from '@/components/app-shell/workspace-switcher';
import { getOwnedWorkspace, getProfile, listWorkspaces } from '@/lib/workspaces/queries';
import { ja } from '@/messages/ja';

export default async function WorkspaceLayout({ children, params }: LayoutProps<'/w/[workspaceId]'>) {
  const { workspaceId } = await params;
  const [workspace, workspaces, profile] = await Promise.all([
    getOwnedWorkspace(workspaceId),
    listWorkspaces(),
    getProfile(),
  ]);

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar
        workspaceId={workspace.id}
        switcher={<WorkspaceSwitcher key={workspace.id} current={workspace} workspaces={workspaces} />}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-end border-b border-stone-200 bg-white px-6 py-2">
          <UserMenu displayName={profile.display_name} />
        </header>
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
