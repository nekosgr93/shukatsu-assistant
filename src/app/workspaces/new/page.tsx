import Link from 'next/link';
import { UserMenu } from '@/components/app-shell/user-menu';
import { WorkspaceLinks } from '@/components/app-shell/workspace-switcher';
import { getProfile, listWorkspaces, todayIn } from '@/lib/workspaces/queries';
import { ja } from '@/messages/ja';
import { NewWorkspaceForm } from './workspace-form';

export default async function NewWorkspacePage() {
  const [workspaces, profile] = await Promise.all([listWorkspaces(), getProfile()]);
  const active = workspaces.filter((w) => !w.archivedAt);

  const isFirst = workspaces.length === 0;
  const allArchived = workspaces.length > 0 && active.length === 0;

  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b border-stone-200 bg-white px-6 py-3">
        <span className="text-sm font-semibold">{ja.appName}</span>
        <UserMenu displayName={profile.display_name} />
      </header>
      <main className="mx-auto max-w-lg px-4 py-10">
        <h1 className="text-xl font-semibold">{isFirst ? ja.workspace.firstTitle : ja.workspace.newTitle}</h1>
        <p className="mt-2 text-sm text-stone-600">
          {allArchived ? ja.workspace.allArchivedDescription : ja.workspace.firstDescription}
        </p>
        <div className="mt-6 rounded-lg border border-stone-200 bg-white p-6 shadow-sm">
          <NewWorkspaceForm defaultStartedOn={todayIn(profile.timezone)} />
        </div>
        {/* 全部封存時，「/」會再導回這裡，所以改成直接列出封存的 workspace 讓使用者查看。 */}
        {allArchived && (
          <div className="mt-6 rounded-lg border border-stone-200 bg-white py-2 shadow-sm">
            <WorkspaceLinks title={ja.workspace.archivedGroup} items={workspaces} />
          </div>
        )}
        {active.length > 0 && (
          <p className="mt-4 text-sm">
            <Link href="/" className="underline">
              {ja.common.back}
            </Link>
          </p>
        )}
      </main>
    </div>
  );
}
