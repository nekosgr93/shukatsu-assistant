import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StatusOption } from '@/lib/applications/types';
import { saveStatusOptions } from '@/lib/status-options/actions';
import { toDraft, toPayload } from '@/lib/status-options/draft';
import { ja } from '@/messages/ja';
import { StatusOptionsEditor } from './status-options-editor';

vi.mock('@/lib/status-options/actions', () => ({ saveStatusOptions: vi.fn() }));
const save = vi.mocked(saveStatusOptions);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  save.mockReset();
});

const t = ja.statusOptions;
const opts: StatusOption[] = [
  { id: 'a', label: '未応募', stage: 0, color: 'gray', sortOrder: 10 },
  { id: 'b', label: '書類審査中', stage: 1, color: 'blue', sortOrder: 20 },
  { id: 'c', label: '内定辞退', stage: 4, color: 'gray', sortOrder: 30 },
];
const counts = { b: 2 };

function setup(readOnly = false) {
  render(<StatusOptionsEditor workspaceId="w" options={opts} counts={counts} readOnly={readOnly} />);
}
const row = (label: string) => screen.getByRole('listitem', { name: label });
const nameInput = (label: string) => within(row(label)).getByRole('textbox', { name: t.label });

describe('StatusOptionsEditor', () => {
  it('shows the save bar only after a change, and discarding restores the values', async () => {
    setup();
    expect(screen.queryByRole('button', { name: t.save })).toBeNull();
    await userEvent.type(nameInput('未応募'), '!');
    expect(screen.getByText(t.unsaved)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.save })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: t.discard }));
    expect(screen.queryByText(t.unsaved)).toBeNull();
    expect((nameInput('未応募') as HTMLInputElement).value).toBe('未応募');
  });

  it('disables deleting an option in use', () => {
    setup();
    const r = within(row('書類審査中'));
    expect((r.getByRole('button', { name: ja.common.delete }) as HTMLButtonElement).disabled).toBe(true);
    expect(r.getByText(t.inUseNoDelete(2))).toBeTruthy();
  });

  it('marks an unused option for deletion and can undo it', async () => {
    setup();
    await userEvent.click(within(row('内定辞退')).getByRole('button', { name: ja.common.delete }));
    expect(within(row('内定辞退')).getByText(t.pendingDelete)).toBeTruthy();
    expect(screen.getByText(t.unsaved)).toBeTruthy();

    await userEvent.click(within(row('内定辞退')).getByRole('button', { name: t.undoDelete }));
    expect(screen.queryByText(t.unsaved)).toBeNull();
  });

  it('saves the whole draft once and shows the result', async () => {
    const saved = opts.map((o) => (o.id === 'a' ? { ...o, label: '未応募!' } : o));
    save.mockResolvedValue({ ok: true, options: saved });
    setup();
    await userEvent.type(nameInput('未応募'), '!');
    await userEvent.click(screen.getByRole('button', { name: t.save }));

    expect(save).toHaveBeenCalledExactlyOnceWith('w', toPayload(toDraft(saved)));
    expect(await screen.findByText(t.saved)).toBeTruthy();
    expect(screen.queryByText(t.unsaved)).toBeNull();
  });

  it('keeps the draft and shows the error when saving fails', async () => {
    save.mockResolvedValue({ ok: false, error: 'だめです' });
    setup();
    await userEvent.type(nameInput('未応募'), '!');
    await userEvent.click(screen.getByRole('button', { name: t.save }));

    expect(await screen.findByText('だめです')).toBeTruthy();
    expect(screen.getByText(t.unsaved)).toBeTruthy();
    expect((nameInput('未応募') as HTMLInputElement).value).toBe('未応募!');
  });

  it('asks before following a link while there are unsaved changes', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(
      <>
        <a href="/elsewhere">elsewhere</a>
        <StatusOptionsEditor workspaceId="w" options={opts} counts={counts} readOnly={false} />
      </>,
    );
    const link = screen.getByRole('link', { name: 'elsewhere' });
    const click = () => {
      const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
      link.dispatchEvent(ev);
      return ev;
    };

    // 沒有修改時不詢問
    click();
    expect(confirm).not.toHaveBeenCalled();

    await userEvent.type(nameInput('未応募'), '!');
    const ev = click();
    expect(confirm).toHaveBeenCalledExactlyOnceWith(t.leaveConfirm);
    expect(ev.defaultPrevented).toBe(true);
  });

  it('lets the navigation through when the user confirms leaving', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(
      <>
        <a href="/elsewhere">elsewhere</a>
        <StatusOptionsEditor workspaceId="w" options={opts} counts={counts} readOnly={false} />
      </>,
    );
    await userEvent.type(nameInput('未応募'), '!');
    const link = screen.getByRole('link', { name: 'elsewhere' });
    const reached = vi.fn();
    link.addEventListener('click', reached);

    const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(ev);
    expect(confirm).toHaveBeenCalledOnce();
    expect(ev.defaultPrevented).toBe(false);
    expect(reached).toHaveBeenCalledOnce();
  });

  it('stops asking once the changes are saved', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    save.mockResolvedValue({ ok: true, options: opts.map((o) => (o.id === 'a' ? { ...o, label: '未応募!' } : o)) });
    render(
      <>
        <a href="/elsewhere">elsewhere</a>
        <StatusOptionsEditor workspaceId="w" options={opts} counts={counts} readOnly={false} />
      </>,
    );
    await userEvent.type(nameInput('未応募'), '!');
    await userEvent.click(screen.getByRole('button', { name: t.save }));
    await screen.findByText(t.saved);

    const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
    screen.getByRole('link', { name: 'elsewhere' }).dispatchEvent(ev);
    expect(confirm).not.toHaveBeenCalled();
    expect(ev.defaultPrevented).toBe(false);
  });

  it('is read-only in an archived workspace', () => {
    setup(true);
    expect((nameInput('未応募') as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByPlaceholderText(t.newLabelPlaceholder)).toBeNull();
  });
});
