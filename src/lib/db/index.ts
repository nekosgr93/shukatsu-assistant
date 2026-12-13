import 'server-only';
import { sql } from 'drizzle-orm';
import { requireUser, type AuthUser } from '@/lib/auth/require-user';
import { db } from './client';

export type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * 以目前登入者的身分執行資料庫操作：開一筆交易，設定 app.user_id 並切換成 app_user 角色，
 * 交易內的查詢都會套用 RLS（policy 用 app.current_user_id() 讀這個值）。fn 丟出例外時整筆 rollback。
 * 沒有登入會導向 /login。使用者 id 只來自 requireUser()，不接受外部傳入。
 *
 * set_config 的第三個參數一定是 true（只在這筆交易內有效），否則用連線池時會把 id 留在連線上。
 *
 * 注意：redirect()、notFound() 會丟例外，請在 withUser 外面呼叫，否則交易會被 rollback。
 */
export async function withUser<T>(fn: (tx: DbTx, user: AuthUser) => Promise<T>): Promise<T> {
  const { user } = await requireUser();

  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${user.id}, true)`);
    await tx.execute(sql`set local role app_user`);
    return fn(tx, user);
  });
}
