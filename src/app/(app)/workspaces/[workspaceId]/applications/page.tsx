import { loadApplicationsPage } from '@/lib/applications/queries';
import { ja } from '@/messages/ja';
import { ApplicationsView } from './applications-view';

/** 應募一覽：資料在 server 讀好，之後的編輯都在 client 端樂觀更新。 */
export default async function ApplicationsPage({ params }: PageProps<'/workspaces/[workspaceId]/applications'>) {
  const { workspaceId } = await params;
  const { workspace, applications, options, sourceOptions, view, timezone } = await loadApplicationsPage(workspaceId);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{ja.nav.applications}</h1>
      <ApplicationsView
        workspaceId={workspace.id}
        readOnly={Boolean(workspace.archivedAt)}
        options={options}
        sourceOptions={sourceOptions}
        initialRows={applications}
        initialView={view}
        timezone={timezone}
      />
    </div>
  );
}
