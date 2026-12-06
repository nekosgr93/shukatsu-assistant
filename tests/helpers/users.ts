// 測試使用者：用 Supabase Admin API 建立（email 一律 @test.invalid），測試結束刪除。
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

export type TestUser = { id: string; email: string };

function adminAuth() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).auth.admin;
}

export async function createTestUser(label: string): Promise<TestUser> {
  const email = `${label}-${randomUUID().slice(0, 8)}@test.invalid`;
  const { data, error } = await adminAuth().createUser({ email, password: randomUUID(), email_confirm: true });
  if (error || !data.user) throw error ?? new Error('createUser failed');
  return { id: data.user.id, email };
}

export async function deleteTestUser(user: TestUser | undefined): Promise<void> {
  if (!user) return;
  const { error } = await adminAuth().deleteUser(user.id);
  if (error) throw error;
}

/** 之後呼叫的 server action 以這個使用者執行；null = 未登入。 */
export function actAs(user: TestUser | null): void {
  (globalThis as { __testUser?: TestUser | null }).__testUser = user;
}
