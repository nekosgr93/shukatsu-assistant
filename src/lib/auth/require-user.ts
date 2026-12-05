import 'server-only';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

/**
 * 取得目前登入的使用者；沒有登入就導向 /login。
 * 每個 Server Action 與需要登入的頁面都要先呼叫它（不能只靠 proxy）。
 * 用 getUser()：會向 Auth 伺服器驗證 token，不只讀 cookie。
 */
export async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  return { supabase, user };
}
