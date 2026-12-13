// 測試使用者：用管理者連線直接寫 users（email 一律 @test.invalid），測試結束刪除。
// 新增 user 時 DB 的 trigger 會自動建立 profile，和正式環境一樣。
import { randomUUID } from 'node:crypto';
import { admin } from './db';

export type TestUser = { id: string; email: string };

/** name：Google 帳號的名字（profile 的顯示名稱來源）。預設用 label。 */
export async function createTestUser(label: string, name: string = label): Promise<TestUser> {
  const id = randomUUID();
  const email = `${label}-${id.slice(0, 8)}@test.invalid`;
  await admin`insert into users (id, name, email, email_verified) values (${id}, ${name}, ${email}, true)`;
  return { id, email };
}

export async function deleteTestUser(user: TestUser | undefined): Promise<void> {
  if (!user) return;
  await admin`delete from users where id = ${user.id}`;
}

/** 之後呼叫的 server action 以這個使用者執行；null = 未登入。 */
export function actAs(user: TestUser | null): void {
  (globalThis as { __testUser?: TestUser | null }).__testUser = user;
}
