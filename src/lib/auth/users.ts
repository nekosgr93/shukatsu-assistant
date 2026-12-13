import 'server-only';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { users } from '@/lib/db/schema';

/**
 * 刪除使用者。profile、session、account、workspace 與其下所有資料由 DB 的 cascade 一併刪除。
 * users 不經過 withUser（app_server 直接有權限），呼叫端要先確認是本人。
 */
export async function deleteUser(id: string): Promise<void> {
  await db.delete(users).where(eq(users.id, id));
}
