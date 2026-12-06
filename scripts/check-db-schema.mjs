// 比對 src/lib/db/schema.ts 與本機 DB 的欄位（名稱、型別、可否為 null）。
// 用法：pnpm db:check（需要 .env.local 的 DATABASE_ADMIN_URL；Node 會直接載入 .ts 檔）
import { existsSync } from 'node:fs';
import { getTableConfig } from 'drizzle-orm/pg-core';
import postgres from 'postgres';
import * as schema from '../src/lib/db/schema.ts';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const sql = postgres(process.env.DATABASE_ADMIN_URL, { max: 1 });

const normalize = (t) => (t === 'time' ? 'time without time zone' : t);
const problems = [];

for (const table of Object.values(schema)) {
  const { name, columns } = getTableConfig(table);
  const rows = await sql`
    select column_name, data_type, is_nullable
    from information_schema.columns
    where table_schema = 'public' and table_name = ${name}`;
  if (rows.length === 0) {
    problems.push(`${name}: table not found in DB`);
    continue;
  }
  const db = new Map(rows.map((r) => [r.column_name, r]));
  for (const col of columns) {
    const r = db.get(col.name);
    if (!r) {
      problems.push(`${name}.${col.name}: missing in DB`);
      continue;
    }
    db.delete(col.name);
    if (normalize(col.getSQLType()) !== r.data_type) {
      problems.push(`${name}.${col.name}: type ${col.getSQLType()} vs DB ${r.data_type}`);
    }
    if (col.notNull !== (r.is_nullable === 'NO')) {
      problems.push(`${name}.${col.name}: notNull ${col.notNull} vs DB nullable ${r.is_nullable}`);
    }
  }
  for (const extra of db.keys()) problems.push(`${name}.${extra}: in DB but not in schema.ts`);
}

await sql.end();
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`schema.ts matches DB (${Object.keys(schema).length} tables)`);
