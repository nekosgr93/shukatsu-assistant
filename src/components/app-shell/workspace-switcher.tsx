import Link from 'next/link';
import { Dropdown } from '@/components/dropdown';
import type { WorkspaceSummary } from '@/lib/workspaces/landing';
import { ja } from '@/messages/ja';

/** 左上角的 workspace 下拉選單：未封存與封存分開顯示。 */
export function WorkspaceSwitcher({
  current,
  workspaces,
}: {
  current: { id: string; name: string };
  workspaces: WorkspaceSummary[];
}) {
  const active = workspaces.filter((w) => !w.archivedAt);
  const archived = workspaces.filter((w) => w.archivedAt);

  return (
    <Dropdown
      summary={
        <>
          <span className="truncate">{current.name}</span>
          <span aria-hidden>▾</span>
        </>
      }
      summaryClassName="flex cursor-pointer list-none items-center justify-between gap-2 rounded-md border border-stone-200 bg-white px-3 py-2 text-sm font-medium hover:bg-stone-50"
      panelClassName="absolute left-0 z-20 mt-1 w-64 rounded-md border border-stone-200 bg-white py-1 shadow-lg"
    >
      <WorkspaceLinks title={ja.workspace.activeGroup} items={active} currentId={current.id} />
      <WorkspaceLinks title={ja.workspace.archivedGroup} items={archived} currentId={current.id} />
      <div className="border-t border-stone-100 pt-1">
        <Link href="/workspaces/new" className="block px-4 py-2 text-sm text-stone-600 hover:bg-stone-100">
          {ja.workspace.newWorkspace}
        </Link>
      </div>
    </Dropdown>
  );
}

export function WorkspaceLinks({
  title,
  items,
  currentId,
}: {
  title: string;
  items: WorkspaceSummary[];
  currentId?: string;
}) {
  if (items.length === 0) return null;
  return (
    <div className="py-1">
      <p className="px-4 py-1 text-xs font-semibold text-stone-400">{title}</p>
      {items.map((w) => (
        <Link
          key={w.id}
          href={`/workspaces/${w.id}`}
          aria-current={w.id === currentId ? 'page' : undefined}
          className="block truncate px-4 py-2 text-sm hover:bg-stone-100 aria-[current=page]:font-semibold"
        >
          {w.name}
        </Link>
      ))}
    </div>
  );
}
