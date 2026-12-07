import { Card } from '@/components/ui';
import { listStatusOptionsWithCounts } from '@/lib/status-options/queries';
import { getOwnedWorkspace } from '@/lib/workspaces/queries';
import { ja } from '@/messages/ja';
import { StatusOptionsEditor } from './status-options-editor';

/** 進捗選項的獨立頁面：編輯完按「保存」一次送出。 */
export default async function StatusOptionsPage({ params }: PageProps<'/workspaces/[workspaceId]/status-options'>) {
  const { workspaceId } = await params;
  const ws = await getOwnedWorkspace(workspaceId);
  const { options, counts } = await listStatusOptionsWithCounts(ws.id);

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-xl font-semibold">{ja.statusOptions.section}</h1>
      <Card>
        <StatusOptionsEditor workspaceId={ws.id} options={options} counts={counts} readOnly={Boolean(ws.archivedAt)} />
      </Card>
    </div>
  );
}
