import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SourceOption } from '@/lib/applications/types';
import { saveSourceOptions } from '@/lib/source-options/actions';
import { ja } from '@/messages/ja';
import { SourceOptionsEditor } from './source-options-editor';

vi.mock('@/lib/source-options/actions', () => ({ saveSourceOptions: vi.fn() }));
const save = vi.mocked(saveSourceOptions);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  save.mockReset();
});

const t = ja.statusOptions;
const opts: SourceOption[] = [
  { id: 'a', label: '自己応募', color: 'green', sortOrder: 10 },
  { id: 'b', label: 'LinkedIn', color: 'blue', sortOrder: 20 },
];
const counts = { a: 3 };

function setup() {
  render(<SourceOptionsEditor workspaceId="w" options={opts} counts={counts} readOnly={false} />);
}
const row = (label: string) => screen.getByRole('listitem', { name: label });

describe('SourceOptionsEditor', () => {
  it('asks before deleting a source in use, and does not save when cancelled', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    setup();
    expect(within(row('自己応募')).getByText(t.inUse(3))).toBeTruthy();
    await userEvent.click(within(row('自己応募')).getByRole('button', { name: ja.common.delete }));
    await userEvent.click(screen.getByRole('button', { name: t.save }));
    expect(confirm).toHaveBeenCalledWith('3 件の応募が未設定になります。削除しますか？');
    expect(save).not.toHaveBeenCalled();
  });

  it('saves after confirming', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    save.mockResolvedValue({ ok: true, options: [opts[1]] });
    setup();
    await userEvent.click(within(row('自己応募')).getByRole('button', { name: ja.common.delete }));
    await userEvent.click(screen.getByRole('button', { name: t.save }));
    expect(save).toHaveBeenCalledWith('w', { options: [{ id: 'b', label: 'LinkedIn', color: 'blue' }], deleteIds: ['a'] });
  });

  it('deletes an unused source without asking', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    save.mockResolvedValue({ ok: true, options: [opts[0]] });
    setup();
    await userEvent.click(within(row('LinkedIn')).getByRole('button', { name: ja.common.delete }));
    await userEvent.click(screen.getByRole('button', { name: t.save }));
    expect(confirm).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledOnce();
  });

  it('has no stage selector', () => {
    setup();
    expect(screen.queryByRole('combobox', { name: t.stage })).toBeNull();
  });
});
