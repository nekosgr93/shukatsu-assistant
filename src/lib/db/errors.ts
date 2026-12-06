/** postgres.js 的錯誤欄位（只取需要的部分）。 */
export type PgError = { message: string; code?: string; constraint?: string };

/**
 * 從例外裡找出 PostgreSQL 回傳的錯誤。Drizzle 會把 postgres.js 的錯誤包在 cause 裡，
 * 所以沿著 cause 往下找；找不到就回傳 null。
 */
export function pgErrorOf(e: unknown): PgError | null {
  let cur: unknown = e;
  for (let depth = 0; cur && depth < 5; depth++) {
    if (typeof cur === 'object' && (cur as { name?: string }).name === 'PostgresError') {
      const err = cur as { message: string; code?: string; constraint_name?: string };
      return { message: err.message, code: err.code, constraint: err.constraint_name };
    }
    cur = (cur as { cause?: unknown }).cause;
  }
  return null;
}
