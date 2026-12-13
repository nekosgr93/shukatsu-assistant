import { toNextJsHandler } from 'better-auth/next-js';
import { auth } from '@/lib/auth/auth';

// Better Auth 的 API（Google 登入的跳轉與 callback、取得 session、登出）。
export const { GET, POST } = toNextJsHandler(auth);
