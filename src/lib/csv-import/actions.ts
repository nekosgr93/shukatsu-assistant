'use server';

import { asc, eq, max, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { firstIssue, type ActionResult } from '@/lib/action-result';
import { applicationRowColumns, sourceOptionColumns, statusOptionColumns } from '@/lib/applications/queries';
import type { ApplicationRow, StatusOption } from '@/lib/applications/types';
import { withUser } from '@/lib/db';
import { pgErrorOf } from '@/lib/db/errors';
import { applications, sourceOptions, statusChanges, statusOptions } from '@/lib/db/schema';
import { ensureWritable } from '@/lib/workspaces/guards';
import { getOwnedWorkspace, getProfile } from '@/lib/workspaces/queries';
import { ja } from '@/messages/ja';
import { importPayloadSchema } from './payload-schema';
import type { ImportPayload } from './types';

export type ImportResult = ActionResult & { rows?: ApplicationRow[]; options?: StatusOption[] };

/** 資料不符時丟出，在最外層轉成錯誤訊息（交易會 rollback）。 */
class ActionError extends Error {}

function toError(e: unknown): ActionResult {
  if (e instanceof ActionError) return { ok: false, error: e.message };
  const pg = pgErrorOf(e);
  if (pg?.constraint === 'status_options_workspace_id_label_key') return { ok: false, error: ja.statusOptions.duplicateLabel };
  // 操作途中 workspace 被封存：RLS 擋下 insert 時會出現這個訊息。
  if (pg?.message.includes('row-level security')) return { ok: false, error: ja.workspace.archivedReadOnly };
  console.error(e);
  return { ok: false, error: ja.common.unexpectedError };
}

/** 一次寫入整批應募與新的進捗、來源選項；全部在同一筆交易，任何一步失敗就整批不寫。 */
export async function importApplications(workspaceId: string, payload: ImportPayload): Promise<ImportResult> {
  const ws = await getOwnedWorkspace(workspaceId);
  const blocked = ensureWritable(ws);
  if (blocked) return blocked;
  const parsed = importPayloadSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const { newOptions, rows } = parsed.data;
  const { timezone } = await getProfile();

  try {
    const result = await withUser(async (tx) => {
      const existing = await tx.select(statusOptionColumns).from(statusOptions).where(eq(statusOptions.workspaceId, ws.id));
      const byId = new Map(existing.map((o) => [o.id, o]));

      for (const r of rows) {
        if ('optionId' in r.status && !byId.has(r.status.optionId)) throw new ActionError(ja.applications.optionNotFound);
      }
      const labels = new Set(existing.map((o) => o.label));
      for (const o of newOptions) {
        if (labels.has(o.label)) throw new ActionError(ja.statusOptions.duplicateLabel);
      }

      // 新選項：sortOrder 接在現有最大值後面，每個 +10
      const [{ top }] = await tx
        .select({ top: max(statusOptions.sortOrder) })
        .from(statusOptions)
        .where(eq(statusOptions.workspaceId, ws.id));
      const labelById = new Map(existing.map((o) => [o.id, o.label]));
      const created = new Map<string, { id: string; label: string; stage: number }>();
      for (const [i, o] of newOptions.entries()) {
        const [inserted] = await tx
          .insert(statusOptions)
          .values({ workspaceId: ws.id, label: o.label, stage: o.stage, color: o.color, sortOrder: (top ?? 0) + 10 * (i + 1) })
          .returning({ id: statusOptions.id });
        labelById.set(inserted.id, o.label);
        created.set(o.key, { id: inserted.id, label: o.label, stage: o.stage });
      }

      // 每一列對應到實際的選項 id、label、stage（選項的 stage 為 null 時沿用該列的 stage）
      const targets = rows.map((r) => {
        if ('optionId' in r.status) {
          const o = byId.get(r.status.optionId)!;
          return { id: o.id, label: o.label, stage: o.stage ?? r.stage };
        }
        return created.get(r.status.newKey)!;
      });

      // 來源：依名稱對到既有選項；找不到的依出現順序新增（灰色，排在最後）
      const existingSources = await tx.select(sourceOptionColumns).from(sourceOptions).where(eq(sourceOptions.workspaceId, ws.id));
      const sourceByLabel = new Map(existingSources.map((o) => [o.label, o.id]));
      const missing = [...new Set(rows.map((r) => r.source).filter((l) => l !== '' && !sourceByLabel.has(l)))];
      if (missing.length > 0) {
        const topSource = existingSources.reduce((m, o) => Math.max(m, o.sortOrder), 0);
        const created = await tx
          .insert(sourceOptions)
          .values(missing.map((label, i) => ({ workspaceId: ws.id, label, color: 'gray', sortOrder: topSource + 10 * (i + 1) })))
          .returning({ id: sourceOptions.id, label: sourceOptions.label });
        for (const o of created) sourceByLabel.set(o.label, o.id);
      }
      const sourceIds = rows.map((r) => (r.source === '' ? null : sourceByLabel.get(r.source)!));

      const inserted = await tx
        .insert(applications)
        .values(
          rows.map((r, i) => ({
            workspaceId: ws.id,
            company: r.company,
            jobTitle: r.jobTitle,
            jobUrl: r.jobUrl,
            industry: r.industry,
            priority: r.priority,
            memo: r.memo,
            location: r.location,
            salary: r.salary,
            sourceOptionId: sourceIds[i],
            appliedOn: r.appliedOn,
            statusOptionId: targets[i].id,
            stage: targets[i].stage,
            ...(r.updatedOn ? { updatedAt: sql`(${r.updatedOn}::date)::timestamp at time zone ${timezone}` } : {}),
          })),
        )
        .returning(applicationRowColumns);

      await tx
        .insert(statusChanges)
        .values(inserted.map((a) => ({ applicationId: a.id, fromLabel: null, toLabel: labelById.get(a.statusOptionId)! })));

      const options = await tx
        .select(statusOptionColumns)
        .from(statusOptions)
        .where(eq(statusOptions.workspaceId, ws.id))
        .orderBy(asc(statusOptions.sortOrder));
      return { rows: inserted, options };
    });
    revalidatePath(`/workspaces/${ws.id}`, 'layout');
    return { ok: true, ...result };
  } catch (e) {
    return toError(e);
  }
}
