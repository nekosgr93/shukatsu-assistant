'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth } from './auth';

// 登入（Google）在瀏覽器端執行，見 src/app/(auth)/google-button.tsx。

/** 登出目前這個裝置：刪除這個 session，並清掉 cookie。 */
export async function signOut() {
  await auth.api.signOut({ headers: await headers() });
  redirect('/login');
}
