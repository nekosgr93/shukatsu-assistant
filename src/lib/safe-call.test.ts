import { describe, expect, it, vi } from 'vitest';
import { ja } from '@/messages/ja';
import { safeCall } from './safe-call';

describe('safeCall', () => {
  it('turns a thrown action into { ok: false }', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(safeCall(async () => Promise.reject(new Error('ECONNREFUSED')))).resolves.toEqual({
      ok: false,
      error: ja.common.unexpectedError,
    });
  });

  it('passes results through unchanged', async () => {
    await expect(safeCall(async () => ({ ok: true, row: { id: 1 } }))).resolves.toEqual({ ok: true, row: { id: 1 } });
    await expect(safeCall(async () => ({ ok: false, error: 'x' }))).resolves.toEqual({ ok: false, error: 'x' });
  });
});
