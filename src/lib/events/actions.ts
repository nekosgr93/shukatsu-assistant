'use server';

import { and, asc, eq, gt, lt, ne } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { firstIssue, type ActionResult } from '@/lib/action-result';
import { statusOptionColumns } from '@/lib/applications/queries';
import { withUser, type DbTx } from '@/lib/db';
import { pgErrorOf } from '@/lib/db/errors';
import { applications, events, statusOptions } from '@/lib/db/schema';
import { ensureWritable } from '@/lib/workspaces/guards';
import { getOwnedWorkspace, getProfile, type Workspace } from '@/lib/workspaces/queries';
import { UUID_PATTERN } from '@/lib/workspaces/schemas';
import { ja } from '@/messages/ja';
import type { EventKind } from './constants';
import { eventTitle, formatRange } from './format';
import { eventColumns, toCalendarEvent } from './queries';
import { eventInputSchema } from './schemas';
import { suggestStatus } from './suggest';
import { isValidLocal, localToUtc, utcToLocal } from './time';
import type { EventInput, EventResult } from './types';

const t = ja.events;

/** 找不到資料時丟出，在 action 最外層轉成錯誤訊息（交易會 rollback）。 */
class ActionError extends Error {}

function toError(e: unknown): ActionResult {
  if (e instanceof ActionError) return { ok: false, error: e.message };
  const pg = pgErrorOf(e);
  // 操作途中 workspace 被封存：RLS 擋下寫入時會出現這個訊息。
  if (pg?.message.includes('row-level security')) return { ok: false, error: ja.workspace.archivedReadOnly };
  // 檢查之後、寫入之前，別的分頁先存了重疊的行程：由 DB 的 exclusion constraint 擋下。
  if (pg?.code === '23P01') return { ok: false, error: t.overlapUnknown };
  console.error(e);
  return { ok: false, error: ja.common.unexpectedError };
}

type Prepared = { ws: Workspace; timezone: string; values: Omit<typeof events.$inferInsert, 'workspaceId'> };

/** 共同的前置處理：workspace 可寫入、驗證、時間轉成 UTC。 */
async function prepare(workspaceId: string, input: EventInput): Promise<Prepared | ActionResult> {
  const ws = await getOwnedWorkspace(workspaceId);
  const blocked = ensureWritable(ws);
  if (blocked) return blocked;
  const parsed = eventInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const { start, end, ...rest } = parsed.data;

  const { timezone } = await getProfile();
  if (!isValidLocal(start, timezone) || !isValidLocal(end, timezone)) return { ok: false, error: t.invalidTime };
  const startsAt = localToUtc(start, timezone);
  const endsAt = localToUtc(end, timezone);
  if (endsAt <= startsAt) return { ok: false, error: t.endBeforeStart };
  return { ws, timezone, values: { ...rest, startsAt, endsAt } };
}

const isPrepared = (x: Prepared | ActionResult): x is Prepared => 'ws' in x;

/** 連結的應募必須屬於這個 workspace；回傳它目前的進捗。 */
async function linkedApplication(tx: DbTx, workspaceId: string, applicationId: string) {
  const [app] = await tx
    .select({ id: applications.id, statusOptionId: applications.statusOptionId })
    .from(applications)
    .where(and(eq(applications.workspaceId, workspaceId), eq(applications.id, applicationId)));
  if (!app) throw new ActionError(t.applicationNotFound);
  return app;
}

async function suggestionFor(tx: DbTx, workspaceId: string, kind: EventKind, app: { id: string; statusOptionId: string }) {
  const options = await tx.select(statusOptionColumns).from(statusOptions).where(eq(statusOptions.workspaceId, workspaceId));
  const option = suggestStatus(kind, app.statusOptionId, options);
  return option ? { applicationId: app.id, option } : undefined;
}

/**
 * 同一個 workspace 裡不能有時間重疊的行程（所有種類都算，首尾相接可以）。
 * 撞到時告訴使用者是哪一筆；編輯時排除自己。
 */
async function assertNoOverlap(
  tx: DbTx,
  workspaceId: string,
  timezone: string,
  range: { startsAt: string; endsAt: string },
  excludeId?: string,
) {
  const [hit] = await tx
    .select(eventColumns)
    .from(events)
    .leftJoin(applications, eq(applications.id, events.applicationId))
    .where(
      and(
        eq(events.workspaceId, workspaceId),
        lt(events.startsAt, range.endsAt),
        gt(events.endsAt, range.startsAt),
        excludeId ? ne(events.id, excludeId) : undefined,
      ),
    )
    .orderBy(asc(events.startsAt))
    .limit(1);
  if (!hit) return;
  const e = toCalendarEvent(hit);
  throw new ActionError(t.overlap(eventTitle(e), formatRange(utcToLocal(e.startsAt, timezone), utcToLocal(e.endsAt, timezone))));
}

async function readEvent(tx: DbTx, id: string) {
  const [row] = await tx
    .select(eventColumns)
    .from(events)
    .leftJoin(applications, eq(applications.id, events.applicationId))
    .where(eq(events.id, id));
  return toCalendarEvent(row);
}

function revalidate(workspaceId: string) {
  revalidatePath(`/workspaces/${workspaceId}`, 'layout');
}

/** 新增行程。有連結應募時，回傳進捗的建議（不會自動改）。 */
export async function createEvent(workspaceId: string, input: EventInput): Promise<EventResult> {
  const p = await prepare(workspaceId, input);
  if (!isPrepared(p)) return p;
  const { ws, timezone, values } = p;

  try {
    const res = await withUser(async (tx) => {
      const app = values.applicationId ? await linkedApplication(tx, ws.id, values.applicationId) : null;
      await assertNoOverlap(tx, ws.id, timezone, values);
      const [{ id }] = await tx
        .insert(events)
        .values({ ...values, workspaceId: ws.id })
        .returning({ id: events.id });
      const suggestion = app ? await suggestionFor(tx, ws.id, values.kind, app) : undefined;
      return { event: await readEvent(tx, id), suggestion };
    });
    revalidate(ws.id);
    return { ok: true, event: res.event, ...(res.suggestion && { suggestion: res.suggestion }) };
  } catch (e) {
    return toError(e);
  }
}

/** 修改行程。種類或連結的應募有變時，才回傳進捗的建議。 */
export async function updateEvent(workspaceId: string, eventId: string, input: EventInput): Promise<EventResult> {
  const p = await prepare(workspaceId, input);
  if (!isPrepared(p)) return p;
  const { ws, timezone, values } = p;
  if (!UUID_PATTERN.test(eventId)) return { ok: false, error: t.notFound };

  try {
    const res = await withUser(async (tx) => {
      const [prev] = await tx
        .select({ kind: events.kind, applicationId: events.applicationId })
        .from(events)
        .where(and(eq(events.workspaceId, ws.id), eq(events.id, eventId)));
      if (!prev) throw new ActionError(t.notFound);
      const app = values.applicationId ? await linkedApplication(tx, ws.id, values.applicationId) : null;
      await assertNoOverlap(tx, ws.id, timezone, values, eventId);

      await tx
        .update(events)
        .set(values)
        .where(and(eq(events.workspaceId, ws.id), eq(events.id, eventId)));

      const changed = prev.kind !== values.kind || prev.applicationId !== values.applicationId;
      const suggestion = app && changed ? await suggestionFor(tx, ws.id, values.kind, app) : undefined;
      return { event: await readEvent(tx, eventId), suggestion };
    });
    revalidate(ws.id);
    return { ok: true, event: res.event, ...(res.suggestion && { suggestion: res.suggestion }) };
  } catch (e) {
    return toError(e);
  }
}

export async function deleteEvent(workspaceId: string, eventId: string): Promise<ActionResult> {
  const ws = await getOwnedWorkspace(workspaceId);
  const blocked = ensureWritable(ws);
  if (blocked) return blocked;
  if (!UUID_PATTERN.test(eventId)) return { ok: false, error: t.notFound };

  try {
    await withUser(async (tx) => {
      const deleted = await tx
        .delete(events)
        .where(and(eq(events.workspaceId, ws.id), eq(events.id, eventId)))
        .returning({ id: events.id });
      if (deleted.length === 0) throw new ActionError(t.notFound);
    });
    revalidate(ws.id);
    return { ok: true };
  } catch (e) {
    return toError(e);
  }
}
