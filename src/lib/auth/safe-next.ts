/**
 * 只接受站內路徑，避免驗證連結被用來導向外部網站（open redirect）。
 * 不自己比對字串（「/\t/evil.com」這類寫法會繞過），而是實際用 URL 解析，
 * 確認結果仍在同一個 origin，再只回傳 path 部分。
 */
export function safeNextPath(next: string | null | undefined, base: string, fallback = '/'): string {
  if (!next) return fallback;
  try {
    const origin = new URL(base).origin;
    const url = new URL(next, origin);
    if (url.origin !== origin) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
