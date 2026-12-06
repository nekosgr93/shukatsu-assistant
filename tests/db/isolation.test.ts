import postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';

describe('app_server role', () => {
  const raw = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  afterAll(() => raw.end());

  it('cannot read any table without switching to authenticated (withUser)', async () => {
    await expect(raw`select * from workspaces`).rejects.toThrow(/permission denied/);
  });
});
