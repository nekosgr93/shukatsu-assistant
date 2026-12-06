// db project：把依賴 Next request 的模組換成測試用的版本。
import { afterAll, vi } from 'vitest';
import { assertLocalOnly } from './local-only';

assertLocalOnly();

// 「現在是誰」：由 tests/helpers/users.ts 的 actAs() 設定
vi.mock('@/lib/auth/require-user', () => ({
  requireUser: async () => {
    const user = (globalThis as { __testUser?: { id: string; email: string } | null }).__testUser;
    if (!user) {
      const { redirect } = await import('next/navigation');
      redirect('/login');
    }
    return { user: { id: user!.id, email: user!.email } };
  },
  redirectIfLoggedIn: async () => {},
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

// 每個測試檔結束時關掉 app_server 的連線池（src/lib/db/client.ts 存在 globalThis）
afterAll(async () => {
  const g = globalThis as { __pg?: { end: () => Promise<void> } };
  await g.__pg?.end();
  delete g.__pg;
});
