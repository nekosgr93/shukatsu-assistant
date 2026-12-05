'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

// 登入、註冊、密碼重設等 Auth 操作在瀏覽器端執行，見 ./client-auth.ts。

/** 只登出目前這個裝置。 */
export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: 'local' });
  redirect('/login');
}
