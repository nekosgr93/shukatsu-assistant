import { getSessionCookie } from 'better-auth/cookies';
import { NextResponse, type NextRequest } from 'next/server';

const PUBLIC_PATHS = ['/login', '/auth/error', '/api/auth'];

function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * 沒有 session cookie 時，把非公開頁面導向 /login。
 * 這裡只看 cookie 在不在（不查 DB），只做導向、不做權限判斷：
 * 每個頁面／Server Action 仍要透過 requireUser()（withUser）確認 session。
 */
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request) && !isPublicPath(request.nextUrl.pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    // 排除靜態檔案與圖片。
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
