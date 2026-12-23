'use server';

import { and, asc, eq, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { firstIssue, type ActionResult, unexpected } from '@/lib/action-result';
import { withUser } from '@/lib/db';
import { pgErrorOf } from '@/lib/db/errors';
import { applications, statusOptions } from '@/lib/db/schema';
import { ensureWritable } from '@/lib/workspaces/guards';
import { getOwnedWorkspace, getProfile, todayIn, type Workspace } from '@/lib/workspaces/queries';
import { UUID_PATTERN } from '@/lib/workspaces/schemas';
import { ja } from '@/messages/ja';
import { PRIORITY_VALUES, type Priority } from './constants';
import { applicationRowColumns, getApplicationDetail, statusOptionColumns } from './queries';
import { applyStatusChange } from './rules';
import {
  applicationPatchSchema,
  createApplicationSchema,
  idsSchema,
  type ApplicationPatch,
  type CreateApplicationInput,
} from './schemas';
import type { ApplicationDetail, ApplicationRow } from './types';

export type RowResult = ActionResult & { row?: ApplicationRow };
export type RowsResult = ActionResult & { rows?: ApplicationRow[] };

/** 找不到資料時丟出，在 action 最外層轉成錯誤訊息（交易會 rollback）。 */
class ActionError extends Error {}

/** 寫入前的共同檢查：workspace 是自己的、而且沒有封存。 */
async function writableWorkspace(workspaceId: string): Promise<Workspace | ActionResult> {
  const ws = await getOwnedWorkspace(workspaceId);
  return ensureWritable(ws) ?? ws;
}

function isResult(x: Workspace | ActionResult): x is ActionResult {
  return 'ok' in x;
}

/** 交易中的例外轉成畫面用的錯誤訊息。 */
function toError(e: unknown): ActionResult {
  if (e instanceof ActionError) return { ok: false, error: e.message };
  const pg = pgErrorOf(e);
  // 操作途中 workspace 被封存：RLS 擋下 insert 時會出現這個訊息。
  if (pg?.message.includes('row-level security')) return { ok: false, error: ja.workspace.archivedReadOnly };
  // 外鍵違反：指定的來源不存在或屬於別的 workspace（複合外鍵）
  if (pg?.code === '23503') return { ok: false, error: ja.applications.optionNotFound };
  return unexpected('applications', e);
}

function revalidate(workspaceId: string) {
  revalidatePath(`/workspaces/${workspaceId}`, 'layout');
}

/**
 * 新增應募：進捗為指定的選項，沒指定就用 sort_order 最小的選項（預設是「未応募」）。
 * 応募日沒填且 stage ≥ 1 時填今天。不寫變更紀錄。
 */
export async function createApplication(workspaceId: string, input: CreateApplicationInput): Promise<RowResult> {
  const ws = await writableWorkspace(workspaceId);
  if (isResult(ws)) return ws;
  const parsed = createApplicationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const { statusOptionId, ...fields } = parsed.data;
  const today = todayIn((await getProfile()).timezone);

  try {
    const row = await withUser(async (tx) => {
      const [option] = await tx
        .select(statusOptionColumns)
        .from(statusOptions)
        .where(
          statusOptionId
            ? and(eq(statusOptions.workspaceId, ws.id), eq(statusOptions.id, statusOptionId))
            : eq(statusOptions.workspaceId, ws.id),
        )
        .orderBy(asc(statusOptions.sortOrder))
        .limit(1);
      if (!option) throw new ActionError(ja.applications.optionNotFound);
      const stage = option.stage ?? 0;
      const [row] = await tx
        .insert(applications)
        .values({
          ...fields,
          workspaceId: ws.id,
          statusOptionId: option.id,
          stage,
          appliedOn: fields.appliedOn ?? (stage >= 1 ? today : null),
        })
        .returning(applicationRowColumns);
      return row;
    });
    revalidate(ws.id);
    return { ok: true, row };
  } catch (e) {
    return toError(e);
  }
}

/** 修改一筆應募的欄位（進捗以外）。 */
export async function updateApplication(
  workspaceId: string,
  applicationId: string,
  patch: ApplicationPatch,
): Promise<RowResult> {
  const ws = await writableWorkspace(workspaceId);
  if (isResult(ws)) return ws;
  if (!UUID_PATTERN.test(applicationId)) return { ok: false, error: ja.applications.notFound };
  const parsed = applicationPatchSchema.safeParse(patch);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  if (Object.keys(parsed.data).length === 0) return { ok: false, error: ja.common.unexpectedError };

  try {
    const row = await withUser(async (tx) => {
      const [row] = await tx
        .update(applications)
        .set(parsed.data)
        .where(and(eq(applications.workspaceId, ws.id), eq(applications.id, applicationId)))
        .returning(applicationRowColumns);
      if (!row) throw new ActionError(ja.applications.notFound);
      return row;
    });
    revalidate(ws.id);
    return { ok: true, row };
  } catch (e) {
    return toError(e);
  }
}

/** 改進捗（單筆與批次共用）。每筆都套用 applyStatusChange。 */
export async function changeStatus(
  workspaceId: string,
  applicationIds: string[],
  statusOptionId: string,
): Promise<RowsResult> {
  const ws = await writableWorkspace(workspaceId);
  if (isResult(ws)) return ws;
  const ids = idsSchema.safeParse(applicationIds);
  if (!ids.success) return { ok: false, error: firstIssue(ids.error) };
  if (!UUID_PATTERN.test(statusOptionId)) return { ok: false, error: ja.applications.optionNotFound };
  const today = todayIn((await getProfile()).timezone);

  try {
    const rows = await withUser(async (tx) => {
      const options = await tx
        .select(statusOptionColumns)
        .from(statusOptions)
        .where(eq(statusOptions.workspaceId, ws.id));
      const next = options.find((o) => o.id === statusOptionId);
      if (!next) throw new ActionError(ja.applications.optionNotFound);
      const labels = new Map(options.map((o) => [o.id, o.label]));

      const targets = await tx
        .select({
          id: applications.id,
          statusOptionId: applications.statusOptionId,
          stage: applications.stage,
          appliedOn: applications.appliedOn,
        })
        .from(applications)
        .where(and(eq(applications.workspaceId, ws.id), inArray(applications.id, ids.data)));
      if (targets.length !== new Set(ids.data).size) throw new ActionError(ja.applications.notFound);

      for (const app of targets) {
        await applyStatusChange(tx, app, next, today, labels.get(app.statusOptionId));
      }
      return tx
        .select(applicationRowColumns)
        .from(applications)
        .where(and(eq(applications.workspaceId, ws.id), inArray(applications.id, ids.data)));
    });
    revalidate(ws.id);
    return { ok: true, rows };
  } catch (e) {
    return toError(e);
  }
}

/** 批次改順位。 */
export async function setPriority(
  workspaceId: string,
  applicationIds: string[],
  priority: Priority,
): Promise<RowsResult> {
  const ws = await writableWorkspace(workspaceId);
  if (isResult(ws)) return ws;
  const ids = idsSchema.safeParse(applicationIds);
  if (!ids.success) return { ok: false, error: firstIssue(ids.error) };
  if (!PRIORITY_VALUES.includes(priority)) return { ok: false, error: ja.common.unexpectedError };

  try {
    const rows = await withUser(async (tx) => {
      const rows = await tx
        .update(applications)
        .set({ priority })
        .where(and(eq(applications.workspaceId, ws.id), inArray(applications.id, ids.data)))
        .returning(applicationRowColumns);
      if (rows.length !== new Set(ids.data).size) throw new ActionError(ja.applications.notFound);
      return rows;
    });
    revalidate(ws.id);
    return { ok: true, rows };
  } catch (e) {
    return toError(e);
  }
}

/** 刪除應募（變更紀錄一併刪除）。 */
export async function deleteApplications(workspaceId: string, applicationIds: string[]): Promise<ActionResult> {
  const ws = await writableWorkspace(workspaceId);
  if (isResult(ws)) return ws;
  const ids = idsSchema.safeParse(applicationIds);
  if (!ids.success) return { ok: false, error: firstIssue(ids.error) };

  try {
    await withUser(async (tx) => {
      const deleted = await tx
        .delete(applications)
        .where(and(eq(applications.workspaceId, ws.id), inArray(applications.id, ids.data)))
        .returning({ id: applications.id });
      if (deleted.length !== new Set(ids.data).size) throw new ActionError(ja.applications.notFound);
    });
    revalidate(ws.id);
    return { ok: true };
  } catch (e) {
    return toError(e);
  }
}

/** 詳細側欄用：讀取一筆應募的進捗變更紀錄和行程（封存的 workspace 也可以讀）。 */
export async function fetchApplicationDetail(workspaceId: string, applicationId: string): Promise<ApplicationDetail> {
  if (!UUID_PATTERN.test(applicationId)) return { history: [], events: [] };
  return getApplicationDetail(workspaceId, applicationId);
}
