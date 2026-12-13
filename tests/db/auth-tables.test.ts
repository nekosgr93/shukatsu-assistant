import postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';
import { admin, closeAdmin } from '../helpers/db';
import { createTestUser, deleteTestUser, type TestUser } from '../helpers/users';

const created: TestUser[] = [];

afterAll(async () => {
  await Promise.all(created.map(deleteTestUser));
  await closeAdmin();
});

describe('Better Auth tables', () => {
  const raw = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  afterAll(() => raw.end());

  it('app_server can use the auth tables without switching roles', async () => {
    await expect(raw`select id from users limit 1`).resolves.toBeDefined();
    await expect(raw`select id from sessions limit 1`).resolves.toBeDefined();
    await expect(raw`select id from accounts limit 1`).resolves.toBeDefined();
    await expect(raw`select id from verifications limit 1`).resolves.toBeDefined();
  });
});

describe('profile created on sign-up', () => {
  it('creates a profile when a user is inserted', async () => {
    const u = await createTestUser('profile', 'テスト 太郎');
    created.push(u);
    const [p] = await admin`select display_name, notify_email, timezone from profiles where user_id = ${u.id}`;
    expect({ ...p }).toEqual({ display_name: 'テスト 太郎', notify_email: u.email, timezone: 'Asia/Tokyo' });
  });

  it('falls back to the email local part when the name is empty', async () => {
    const u = await createTestUser('noname', '');
    created.push(u);
    const [p] = await admin`select display_name from profiles where user_id = ${u.id}`;
    expect(p.display_name).toBe(u.email.split('@')[0]);
  });

  it('truncates a long name to 50 characters', async () => {
    const u = await createTestUser('longname', 'あ'.repeat(60));
    created.push(u);
    const [p] = await admin`select display_name from profiles where user_id = ${u.id}`;
    expect(p.display_name).toBe('あ'.repeat(50));
  });
});
