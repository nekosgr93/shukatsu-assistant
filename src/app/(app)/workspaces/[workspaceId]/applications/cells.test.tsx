import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ja } from '@/messages/ja';
import { BadgeSelect, LinkCell } from './cells';

afterEach(cleanup);

/** 跟表格一樣放在 td 裡渲染：浮動選單不能是 td 的子孫（td 有 overflow-hidden）。 */
function inCell(ui: ReactNode) {
  render(
    <table>
      <tbody>
        <tr>
          <td data-testid="cell" className="overflow-hidden">
            {ui}
          </td>
        </tr>
      </tbody>
    </table>,
  );
  return screen.getByTestId('cell');
}

const choices = [
  { value: 'a', label: '未応募', color: 'gray' },
  { value: 'b', label: '書類審査中', color: 'blue' },
];

describe('BadgeSelect', () => {
  it('opens a listbox rendered outside the table cell', async () => {
    const cell = inCell(<BadgeSelect label="進捗" value="a" choices={choices} onChange={() => {}} />);
    await userEvent.click(within(cell).getByRole('button', { name: '進捗' }));
    const list = screen.getByRole('listbox');
    expect(cell.contains(list)).toBe(false);
    expect(document.body.contains(list)).toBe(true);
  });

  it('calls onChange once for a different value and closes', async () => {
    const onChange = vi.fn();
    inCell(<BadgeSelect label="進捗" value="a" choices={choices} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: '進捗' }));
    await userEvent.click(screen.getByRole('option', { name: '書類審査中' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith('b');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('does not call onChange when the current value is picked', async () => {
    const onChange = vi.fn();
    inCell(<BadgeSelect label="進捗" value="a" choices={choices} onChange={onChange} />);
    await userEvent.click(screen.getByRole('button', { name: '進捗' }));
    await userEvent.click(screen.getByRole('option', { name: '未応募' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('closes on Escape and on an outside click', async () => {
    inCell(<BadgeSelect label="進捗" value="a" choices={choices} onChange={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: '進捗' }));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: '進捗' }));
    await userEvent.click(document.body);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('renders only the badge when read-only', () => {
    const cell = inCell(<BadgeSelect label="進捗" value="b" choices={choices} onChange={() => {}} readOnly />);
    expect(within(cell).queryByRole('button')).toBeNull();
    expect(within(cell).getByText('書類審査中')).toBeTruthy();
  });
});

describe('LinkCell', () => {
  const t = ja.applications.link;

  it('renders the title as a safe external link, or the URL when there is no title', () => {
    inCell(<LinkCell title="バックエンド" url="https://example.com/job" onSave={() => {}} />);
    const link = screen.getByRole('link', { name: /バックエンド/ });
    expect(link.getAttribute('href')).toBe('https://example.com/job');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    cleanup();

    inCell(<LinkCell title="" url="https://example.com/only" onSave={() => {}} />);
    expect(screen.getByRole('link', { name: /example\.com\/only/ })).toBeTruthy();
  });

  it('never links an unsafe URL', () => {
    inCell(<LinkCell title="職種" url="javascript:alert(1)" onSave={() => {}} />);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('edits title and URL together in a popup outside the cell', async () => {
    const onSave = vi.fn();
    const cell = inCell(<LinkCell title="旧" url="" onSave={onSave} />);
    await userEvent.click(within(cell).getByRole('button', { name: t.edit }));

    const title = screen.getByLabelText(t.title);
    expect(cell.contains(title)).toBe(false);
    await userEvent.clear(title);
    await userEvent.type(title, '新');
    await userEvent.type(screen.getByLabelText(t.url), 'https://a.example');
    await userEvent.click(screen.getByRole('button', { name: ja.common.save }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ jobTitle: '新', jobUrl: 'https://a.example' });
  });

  it('sends only the changed field', async () => {
    const onSave = vi.fn();
    inCell(<LinkCell title="同じ" url="https://a.example" onSave={onSave} />);
    await userEvent.click(screen.getByRole('button', { name: t.edit }));
    await userEvent.clear(screen.getByLabelText(t.url));
    await userEvent.type(screen.getByLabelText(t.url), 'https://b.example{Enter}');
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ jobUrl: 'https://b.example' });
  });

  it('shows an error and does not save a javascript: URL', async () => {
    const onSave = vi.fn();
    inCell(<LinkCell title="x" url="" onSave={onSave} />);
    await userEvent.click(screen.getByRole('button', { name: t.edit }));
    await userEvent.type(screen.getByLabelText(t.url), 'javascript:alert(1){Enter}');
    expect(screen.getByText(ja.applications.invalidUrl)).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('cancels with Escape', async () => {
    const onSave = vi.fn();
    inCell(<LinkCell title="x" url="" onSave={onSave} />);
    await userEvent.click(screen.getByRole('button', { name: t.edit }));
    await userEvent.type(screen.getByLabelText(t.title), 'y');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByLabelText(t.title)).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('has no edit control when read-only', () => {
    inCell(<LinkCell title="x" url="https://a.example" onSave={() => {}} readOnly />);
    expect(screen.queryByRole('button', { name: t.edit })).toBeNull();
  });
});
