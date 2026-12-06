import 'server-only';
import { asc, count, eq } from 'drizzle-orm';
import { statusOptionColumns } from '@/lib/applications/queries';
import type { StatusOption } from '@/lib/applications/types';
import { withUser } from '@/lib/db';
import { applications, statusOptions } from '@/lib/db/schema';

/** 設定頁用：進捗選項（依 sort_order）與每個選項的使用筆數。 */
export async function listStatusOptionsWithCounts(
  workspaceId: string,
): Promise<{ options: StatusOption[]; counts: Record<string, number> }> {
  return withUser(async (tx) => {
    const options = await tx
      .select(statusOptionColumns)
      .from(statusOptions)
      .where(eq(statusOptions.workspaceId, workspaceId))
      .orderBy(asc(statusOptions.sortOrder));
    const rows = await tx
      .select({ id: applications.statusOptionId, n: count() })
      .from(applications)
      .where(eq(applications.workspaceId, workspaceId))
      .groupBy(applications.statusOptionId);
    return { options, counts: Object.fromEntries(rows.map((r) => [r.id, r.n])) };
  });
}
