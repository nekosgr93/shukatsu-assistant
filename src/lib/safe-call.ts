// client 端呼叫 server action 用。action 丟出例外時（連線失敗、資料被刪、部署後 action id 失效）
// 轉成 { ok: false }，讓畫面能還原並顯示錯誤，而不是停在樂觀更新後的狀態。
import { ja } from '../messages/ja';

export async function safeCall<T extends { ok: boolean }>(fn: () => Promise<T>): Promise<T | { ok: false; error: string }> {
  try {
    return await fn();
  } catch (e) {
    console.error(e);
    return { ok: false, error: ja.common.unexpectedError };
  }
}
