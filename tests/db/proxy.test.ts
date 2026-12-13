import { createHmac, randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { proxy } from '@/proxy';
import { admin, closeAdmin } from '../helpers/db';
import { createTestUser, deleteTestUser, type TestUser } from '../helpers/users';

// Better Auth 的 session cookie：`<token>.<HMAC-SHA256(secret, token) 的 base64>`，再 URL encode。
function sessionCookie(token: string): string {
  const signature = createHmac('sha256', process.env.BETTER_AUTH_SECRET!).update(token).digest('base64');
  return `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
}

function request(path: string, cookie?: string): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, { headers: cookie ? { cookie } : {} });
}

describe('proxy', () => {
  let U: TestUser;

  beforeAll(async () => {
    U = await createTestUser('proxy');
  });

  afterAll(async () => {
    await deleteTestUser(U);
    await closeAdmin();
  });

  it('redirects to /login without a session cookie', async () => {
    const res = await proxy(request('/settings'));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get('location')!).pathname).toBe('/login');
  });

  it('lets public paths through without a session cookie', async () => {
    const res = await proxy(request('/login'));
    expect(res.headers.get('location')).toBeNull();
  });

  it('redirects to /login when the session cookie does not match a session', async () => {
    const res = await proxy(request('/settings', sessionCookie(`missing-${randomUUID()}`)));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get('location')!).pathname).toBe('/login');
  });

  it('extends an active session and rewrites the cookie on a full page load', async () => {
    // 1 小時後到期：超過 updateAge（1 天），getSession 會延長 DB 的到期時間並重寫 cookie。
    const token = `tok-${randomUUID()}`;
    await admin`insert into sessions (id, user_id, token, expires_at)
      values (${`s-${token}`}, ${U.id}, ${token}, now() + interval '1 hour')`;

    const res = await proxy(request('/settings', sessionCookie(token)));

    expect(res.headers.get('location')).toBeNull();
    expect(res.headers.get('set-cookie')).toMatch(/better-auth\.session_token=[^;]+;.*Max-Age=\d{6}/i);
    const [s] = await admin`select expires_at > now() + interval '6 days' as extended from sessions where token = ${token}`;
    expect(s.extended).toBe(true);
  });
});
