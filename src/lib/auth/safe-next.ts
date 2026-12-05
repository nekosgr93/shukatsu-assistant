/**
 * 只接受站內路徑，避免驗證連結被用來導向外部網站（open redirect）。
 * 「//evil.com」「/\evil.com」瀏覽器都會當成外部網址，所以一併拒絕。
 */
export function safeNextPath(next: string | null | undefined, fallback = '/'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) {
    return fallback;
  }
  return next;
}
