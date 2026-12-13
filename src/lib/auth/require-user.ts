import 'server-only';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { auth } from './auth';

/** 目前登入的使用者。id 是 users.id（Better Auth 的字串 id）。 */
export type AuthUser = { id: string; email: string };

/**
 * 取得目前登入的使用者；沒有登入就導向 /login。
 * 資料存取請用 withUser（@/lib/db），它會先呼叫這裡。
 * 每次都用 session token 查 DB 確認（不只看 cookie 在不在）。同一個請求內只查一次（React cache）。
 */
export const requireUser = cache(async (): Promise<{ user: AuthUser }> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect('/login');
  return { user: { id: session.user.id, email: session.user.email } };
});

/** 登入頁用：已經登入就導回首頁。 */
export async function redirectIfLoggedIn() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) redirect('/');
}
