import { getSessionCookie } from 'better-auth/cookies';
import { NextResponse, type NextRequest } from 'next/server';
import { auth } from '@/lib/auth/auth';

const PUBLIC_PATHS = ['/login', '/auth/error', '/api/auth'];

function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function redirectToLogin(request: NextRequest) {
  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  return NextResponse.redirect(url);
}

/**
 * 非公開頁面：沒有有效的 session 就導向 /login。
 *
 * 有 session cookie 時在這裡查一次 session（Next 16 的 proxy 跑在 Node.js，可以查 DB），
 * 原因是 session 的延長：Better Auth 每天延長一次 DB 裡的到期時間並重寫 cookie，
 * 但頁面（Server Component）裡寫不了 cookie，只有 DB 被延長、瀏覽器的 cookie 照樣 7 天後過期。
 * 所以把 getSession 回傳的 set-cookie 轉給瀏覽器。
 *
 * 這裡只做導向，不做權限判斷：每個頁面／Server Action 仍要透過 requireUser()（withUser）確認 session。
 */
export async function proxy(request: NextRequest) {
  if (isPublicPath(request.nextUrl.pathname)) return NextResponse.next();
  if (!getSessionCookie(request)) return redirectToLogin(request);

  const result = await auth.api.getSession({ headers: request.headers, asResponse: true });
  const session = result.ok ? await result.json() : null;
  const response = session ? NextResponse.next() : redirectToLogin(request);
  for (const cookie of result.headers.getSetCookie()) response.headers.append('set-cookie', cookie);
  return response;
}

export const config = {
  matcher: [
    // 排除靜態檔案與圖片。
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
