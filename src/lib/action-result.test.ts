import { afterEach, describe, expect, it, vi } from 'vitest';
import { ja } from '@/messages/ja';
import { unexpected } from './action-result';

describe('unexpected', () => {
  afterEach(() => vi.restoreAllMocks());

  it('logs the original error with its context and returns only the generic message', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const err = new Error('relation "source_options" does not exist');

    expect(unexpected('createWorkspace', err)).toEqual({ ok: false, error: ja.common.unexpectedError });
    expect(log).toHaveBeenCalledWith('[createWorkspace]', err);
  });

  it('carries the submitted values back to the form', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(unexpected('updateProfile', new Error('x'), { displayName: 'A' })).toEqual({
      ok: false,
      error: ja.common.unexpectedError,
      values: { displayName: 'A' },
    });
  });
});
