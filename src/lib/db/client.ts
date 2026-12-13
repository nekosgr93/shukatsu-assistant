import 'server-only';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

// 直連 Postgres 的連線。只給 ./index.ts（withUser）和 src/lib/auth/（auth.ts、users.ts：auth 表格不經過 withUser）使用，
// 其他地方一律透過 withUser，不要直接 import 這個檔案。
// 連線角色是 app_server：不切換成 app_user 就沒有任何應用資料表的權限。

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  // prepare: false — 正式環境走 Neon 的 pooled connection（transaction 模式），不支援 prepared statements。
  return postgres(url, { prepare: false });
}

// 開發時 HMR 會重新執行模組，存在 globalThis 避免每次都開新的連線池。
const globalForDb = globalThis as unknown as { __pg?: ReturnType<typeof postgres> };
const sql = globalForDb.__pg ?? connect();
if (process.env.NODE_ENV !== 'production') globalForDb.__pg = sql;

export const db = drizzle(sql, { schema });
