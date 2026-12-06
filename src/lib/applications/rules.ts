import 'server-only';
import { eq } from 'drizzle-orm';
import type { DbTx } from '@/lib/db';
import { applications, statusChanges, statusOptions } from '@/lib/db/schema';
import type { StatusOption } from './types';

/**
 * 改進捗的商業規則（phase_1.md 第 3、4 節）。行內編輯、批次操作、刪除選項時的改派都用這個函式，
 * 必須在呼叫端的 withUser 交易裡執行。
 * 1. 新 stage = 新選項的 stage；新選項是「沿用前一個」（null）就保留原本的 stage。
 * 2. 選項有變時寫一筆 status_changes（存選項名稱）。
 * 3. 応募日是空的、且新 stage ≥ 1 時，填入 today（使用者時區）；已有值就不覆蓋。
 *
 * fromLabel 可以由呼叫端先查好傳入（批次時省去逐筆查詢）。
 */
export async function applyStatusChange(
  tx: DbTx,
  app: { id: string; statusOptionId: string; stage: number; appliedOn: string | null },
  next: StatusOption,
  today: string,
  fromLabel?: string,
): Promise<{ stage: number; appliedOn: string | null }> {
  // 改成同一個選項：什麼都不變，也不寫紀錄。
  if (next.id === app.statusOptionId) return { stage: app.stage, appliedOn: app.appliedOn };

  const stage = next.stage ?? app.stage;
  const appliedOn = app.appliedOn ?? (stage >= 1 ? today : null);

  let from = fromLabel;
  if (from === undefined) {
    const [prev] = await tx
      .select({ label: statusOptions.label })
      .from(statusOptions)
      .where(eq(statusOptions.id, app.statusOptionId));
    from = prev?.label;
  }
  await tx.insert(statusChanges).values({ applicationId: app.id, fromLabel: from ?? null, toLabel: next.label });

  await tx
    .update(applications)
    .set({ statusOptionId: next.id, stage, appliedOn })
    .where(eq(applications.id, app.id));

  return { stage, appliedOn };
}
