// db project 的 globalSetup：只連本機、Supabase 要有開、清掉上次殘留的測試使用者。
import { createClient } from '@supabase/supabase-js';
import { existsSync } from 'node:fs';
import postgres from 'postgres';
import { assertLocalOnly } from './local-only';

export default async function setup() {
  if (existsSync('.env.local')) process.loadEnvFile('.env.local');
  assertLocalOnly();

  const sql = postgres(process.env.DATABASE_ADMIN_URL!, { max: 1, connect_timeout: 5 });
  try {
    await sql`select 1`;
  } catch {
    throw new Error('ローカルの Postgres に接続できません。先に `supabase start` を実行してください。');
  } finally {
    await sql.end();
  }

  const auth = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).auth.admin;
  for (let page = 1; ; page++) {
    const { data, error } = await auth.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const leftovers = data.users.filter((u) => u.email?.endsWith('@test.invalid'));
    for (const u of leftovers) await auth.deleteUser(u.id);
    if (data.users.length < 1000) break;
  }
}
