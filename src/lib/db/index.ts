import 'server-only';
import type { User } from '@supabase/supabase-js';
import { sql } from 'drizzle-orm';
import { requireUser } from '@/lib/auth/require-user';
import { db } from './client';

export type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * 以目前登入者的身分執行資料庫操作：開一筆交易，設定 JWT claims 並切換成 authenticated 角色，
 * 交易內的查詢都會套用 RLS。fn 丟出例外時整筆 rollback。
 * 沒有登入會導向 /login。使用者 id 只來自 requireUser()，不接受外部傳入。
 *
 * 注意：redirect()、notFound() 會丟例外，請在 withUser 外面呼叫，否則交易會被 rollback。
 */
export async function withUser<T>(fn: (tx: DbTx, user: User) => Promise<T>): Promise<T> {
  const { user } = await requireUser();
  const claims = JSON.stringify({ sub: user.id, role: 'authenticated' });

  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
    await tx.execute(sql`set local role authenticated`);
    return fn(tx, user);
  });
}
