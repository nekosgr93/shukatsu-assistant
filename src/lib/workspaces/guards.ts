import type { ActionResult } from '@/lib/action-result';
import { ja } from '@/messages/ja';

/**
 * 封存中的 workspace 不能寫入。之後所有會寫入 workspace 子資料的 action 都要先檢查：
 * `const blocked = ensureWritable(ws); if (blocked) return blocked;`
 * DB 端（RLS＋trigger）是第二道防線。
 */
export function ensureWritable(ws: { archived_at: string | null }): ActionResult | null {
  return ws.archived_at ? { ok: false, error: ja.workspace.archivedReadOnly } : null;
}
