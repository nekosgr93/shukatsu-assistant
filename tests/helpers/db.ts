// 管理者連線（繞過 RLS）：準備資料、確認 DB 裡的實際值。
import postgres from 'postgres';
import { DEFAULT_SOURCE_OPTIONS, DEFAULT_STATUS_OPTIONS } from '@/lib/workspaces/defaults';
import type { TestUser } from './users';

export const admin = postgres(process.env.DATABASE_ADMIN_URL!, { max: 2, onnotice: () => {} });

export async function closeAdmin(): Promise<void> {
  await admin.end();
}

/** 直接建立 workspace 與預設進捗、來源選項。options、sources：label → id。 */
export async function makeWorkspace(
  user: TestUser,
  name = 'テスト',
): Promise<{ id: string; options: Record<string, string>; sources: Record<string, string> }> {
  const [ws] = await admin`insert into workspaces (owner_id, name) values (${user.id}, ${name}) returning id`;
  const options: Record<string, string> = {};
  for (const o of DEFAULT_STATUS_OPTIONS) {
    const [row] = await admin`
      insert into status_options (workspace_id, label, stage, color, sort_order)
      values (${ws.id}, ${o.label}, ${o.stage}, ${o.color}, ${o.sortOrder}) returning id`;
    options[o.label] = row.id;
  }
  const sources: Record<string, string> = {};
  for (const o of DEFAULT_SOURCE_OPTIONS) {
    const [row] = await admin`
      insert into source_options (workspace_id, label, color, sort_order)
      values (${ws.id}, ${o.label}, ${o.color}, ${o.sortOrder}) returning id`;
    sources[o.label] = row.id;
  }
  return { id: ws.id, options, sources };
}
