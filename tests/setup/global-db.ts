// db project 的 globalSetup：只連本機、Postgres 要有開、清掉上次殘留的測試使用者。
import { existsSync } from 'node:fs';
import postgres from 'postgres';
import { assertLocalOnly } from './local-only';

export default async function setup() {
  if (existsSync('.env.local')) process.loadEnvFile('.env.local');
  assertLocalOnly();

  const sql = postgres(process.env.DATABASE_ADMIN_URL!, { max: 1, connect_timeout: 5, onnotice: () => {} });
  try {
    try {
      await sql`select 1`;
    } catch {
      throw new Error(
        'ローカルの Postgres に接続できません。先に `docker compose up -d db` と `pnpm db:migrate` を実行してください。',
      );
    }
    // profile、workspace などは cascade で一緒に消える
    await sql`delete from users where email like '%@test.invalid'`;
  } finally {
    await sql.end();
  }
}
