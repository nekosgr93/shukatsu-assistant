import type { NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/session';

export function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // 排除靜態檔案與圖片，其餘路徑都更新 session。
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
