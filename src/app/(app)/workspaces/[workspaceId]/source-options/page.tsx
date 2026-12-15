import { Card } from '@/components/ui';
import { listSourceOptionsWithCounts } from '@/lib/source-options/queries';
import { getOwnedWorkspace } from '@/lib/workspaces/queries';
import { ja } from '@/messages/ja';
import { SourceOptionsEditor } from './source-options-editor';

/** 來源（応募経路）選項的獨立頁面：編輯完按「保存」一次送出。 */
export default async function SourceOptionsPage({ params }: PageProps<'/workspaces/[workspaceId]/source-options'>) {
  const { workspaceId } = await params;
  const ws = await getOwnedWorkspace(workspaceId);
  const { options, counts } = await listSourceOptionsWithCounts(ws.id);

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-xl font-semibold">{ja.sourceOptions.section}</h1>
      <Card>
        <SourceOptionsEditor workspaceId={ws.id} options={options} counts={counts} readOnly={Boolean(ws.archivedAt)} />
      </Card>
    </div>
  );
}
