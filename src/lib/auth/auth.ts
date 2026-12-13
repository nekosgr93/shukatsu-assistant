import 'server-only';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';
import { db } from '@/lib/db/client';
import { accounts, sessions, users, verifications } from '@/lib/db/schema';

/**
 * Better Auth 的設定。只開 Google 登入，不開 Email＋密碼（不需要寄信服務）。
 * 資料存在 users / sessions / accounts / verifications（db/migrations 建立，app_server 直接讀寫）。
 * secret 和 base URL 讀環境變數 BETTER_AUTH_SECRET、BETTER_AUTH_URL。
 */
export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: 'pg',
    usePlural: true,
    schema: { users, sessions, accounts, verifications },
  }),
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
    },
  },
  // OAuth 的 state 解析前就失敗時（state cookie 對不上等）也導向自己的日文錯誤頁，
  // 不用 Better Auth 內建的英文錯誤頁。state 解析後的失敗由 errorCallbackURL 處理（google-button.tsx）。
  onAPIError: { errorURL: '/auth/error' },
  // Server Action 裡設定的 cookie（登出等）要透過 Next 的 cookies() 寫回去。必須放在最後。
  plugins: [nextCookies()],
});
