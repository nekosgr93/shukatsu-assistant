import 'server-only';
import type { User } from '@supabase/supabase-js';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';

/**
 * 取得目前登入的使用者；沒有登入就導向 /login。
 * 資料存取請用 withUser（@/lib/db），它會先呼叫這裡。
 * 用 getUser()：會向 Auth 伺服器驗證 token，不只讀 cookie。同一個請求內只驗證一次（React cache）。
 */
export const requireUser = cache(async (): Promise<{ user: User }> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/login');
  return { user };
});

/** 登入、註冊等頁面用：已經登入就導回首頁。 */
export async function redirectIfLoggedIn() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) redirect('/');
}
