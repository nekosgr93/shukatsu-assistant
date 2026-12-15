import 'server-only';
import { asc, count, eq, isNotNull, and } from 'drizzle-orm';
import { sourceOptionColumns } from '@/lib/applications/queries';
import type { SourceOption } from '@/lib/applications/types';
import { withUser } from '@/lib/db';
import { applications, sourceOptions } from '@/lib/db/schema';

/** 管理頁用：來源選項（依 sort_order）與每個選項的使用筆數。 */
export async function listSourceOptionsWithCounts(
  workspaceId: string,
): Promise<{ options: SourceOption[]; counts: Record<string, number> }> {
  return withUser(async (tx) => {
    const options = await tx
      .select(sourceOptionColumns)
      .from(sourceOptions)
      .where(eq(sourceOptions.workspaceId, workspaceId))
      .orderBy(asc(sourceOptions.sortOrder));
    const rows = await tx
      .select({ id: applications.sourceOptionId, n: count() })
      .from(applications)
      .where(and(eq(applications.workspaceId, workspaceId), isNotNull(applications.sourceOptionId)))
      .groupBy(applications.sourceOptionId);
    return { options, counts: Object.fromEntries(rows.map((r) => [r.id!, r.n])) };
  });
}
