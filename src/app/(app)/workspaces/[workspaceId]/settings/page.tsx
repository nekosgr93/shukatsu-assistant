import { ConfirmDeleteForm } from '@/components/confirm-delete-form';
import { Card } from '@/components/ui';
import {
  archiveWorkspace,
  deleteWorkspace,
  unarchiveWorkspace,
  updateWorkspace,
} from '@/lib/workspaces/actions';
import { listStatusOptionsWithCounts } from '@/lib/status-options/queries';
import { getOwnedWorkspace } from '@/lib/workspaces/queries';
import { ja } from '@/messages/ja';
import { StatusOptionsEditor } from './status-options-editor';
import { ArchiveToggle, WorkspaceInfoForm } from './workspace-settings-forms';

export default async function WorkspaceSettingsPage({ params }: PageProps<'/workspaces/[workspaceId]/settings'>) {
  const { workspaceId } = await params;
  const ws = await getOwnedWorkspace(workspaceId);
  const archived = Boolean(ws.archivedAt);
  const { options, counts } = await listStatusOptionsWithCounts(ws.id);

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-xl font-semibold">{ja.workspace.settingsTitle}</h1>

      <Card title={ja.workspace.basicInfo}>
        <WorkspaceInfoForm workspace={ws} action={updateWorkspace.bind(null, ws.id)} />
      </Card>

      <Card title={ja.statusOptions.section}>
        <StatusOptionsEditor workspaceId={ws.id} options={options} counts={counts} readOnly={archived} />
      </Card>

      <Card title={ja.workspace.archiveSection}>
        <ArchiveToggle
          key={String(archived)}
          archived={archived}
          archive={archiveWorkspace.bind(null, ws.id)}
          unarchive={unarchiveWorkspace.bind(null, ws.id)}
        />
      </Card>

      <Card title={ja.workspace.deleteSection} className="border-red-200">
        <p className="mb-4 text-sm text-stone-600">{ja.workspace.deleteDescription}</p>
        <ConfirmDeleteForm
          expected={ws.name}
          label={ja.workspace.deleteConfirmLabel(ws.name)}
          buttonLabel={ja.workspace.deleteButton}
          action={deleteWorkspace.bind(null, ws.id)}
        />
      </Card>
    </div>
  );
}
