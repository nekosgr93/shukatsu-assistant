// Next 的 redirect()／notFound() 會丟出帶 digest 的錯誤；測試用來斷言它們。
export async function thrownDigest(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    const digest = (e as { digest?: unknown }).digest;
    if (typeof digest === 'string') return digest;
    throw e;
  }
  throw new Error('expected redirect() or notFound() to be thrown');
}

export const isNotFound = (digest: string) => digest.startsWith('NEXT_HTTP_ERROR_FALLBACK;404');
export const redirectTarget = (digest: string) => (digest.startsWith('NEXT_REDIRECT;') ? digest.split(';')[2] : null);

/** 物件 → FormData（server action 的表單參數）。 */
export function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return fd;
}
