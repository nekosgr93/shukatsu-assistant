import { describe, expect, it } from 'vitest';
import { auth } from '@/lib/auth/auth';

// OAuth 的 state 還沒解析就失敗時（沒有 state、state cookie 對不上：回上一頁、舊分頁、按兩次），
// errorCallbackURL 還拿不到，要靠 onAPIError.errorURL 導向我們自己的日文錯誤頁。
describe('OAuth errors before the state is parsed', () => {
  it('redirects a Google callback without state to /auth/error', async () => {
    const res = await auth.handler(new Request('http://localhost:3000/api/auth/callback/google?code=x'));
    expect(res.status).toBe(302);
    expect(new URL(res.headers.get('location')!, 'http://localhost:3000').pathname).toBe('/auth/error');
  });
});
