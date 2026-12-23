import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApplication, type RowResult } from '@/lib/applications/actions';
import type { ApplicationRow, SourceOption, StatusOption } from '@/lib/applications/types';
import { ja } from '@/messages/ja';
import { NewApplicationDialog } from './new-application-dialog';

vi.mock('@/lib/applications/actions', () => ({ createApplication: vi.fn() }));
const create = vi.mocked(createApplication);

const t = ja.applications;
const d = t.newDialog;

const options: StatusOption[] = [
  { id: 's1', label: '未応募', stage: 0, color: 'gray', sortOrder: 10 },
  { id: 's2', label: '応募完了', stage: 1, color: 'blue', sortOrder: 20 },
];
const sourceOptions: SourceOption[] = [{ id: 'src1', label: '自己応募', color: 'green', sortOrder: 10 }];
const created = { id: 'a1', company: 'A社' } as ApplicationRow;

const onClose = vi.fn();
const onCreated = vi.fn();

beforeEach(() => {
  create.mockResolvedValue({ ok: true, row: created });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function setup() {
  render(
    <NewApplicationDialog workspaceId="w" options={options} sourceOptions={sourceOptions} onClose={onClose} onCreated={onCreated} />,
  );
  return userEvent.setup();
}

const company = () => screen.getByLabelText(t.columns.company);
const submit = () => screen.getByRole('button', { name: d.submit });

describe('NewApplicationDialog', () => {
  it('submits every field in one call and reports the created row', async () => {
    const user = setup();
    await user.type(company(), 'A社');
    await user.type(screen.getByLabelText(t.columns.jobTitle), 'エンジニア');
    await user.click(screen.getByRole('button', { name: t.columns.status }));
    await user.click(screen.getByRole('option', { name: '応募完了' }));
    await user.click(screen.getByRole('button', { name: t.columns.priority }));
    await user.click(screen.getByRole('option', { name: '高' }));
    await user.click(screen.getByRole('button', { name: t.columns.source }));
    await user.click(screen.getByRole('option', { name: '自己応募' }));
    await user.click(submit());

    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(
      'w',
      expect.objectContaining({
        company: 'A社',
        jobTitle: 'エンジニア',
        statusOptionId: 's2',
        priority: 'high',
        sourceOptionId: 'src1',
        appliedOn: null,
      }),
    );
    expect(onCreated).toHaveBeenCalledWith(created);
  });

  it('defaults the status to the first option', async () => {
    const user = setup();
    await user.type(company(), 'A社');
    await user.click(submit());
    expect(create).toHaveBeenCalledWith('w', expect.objectContaining({ statusOptionId: 's1' }));
  });

  it('cannot submit without a company', async () => {
    const user = setup();
    expect(submit()).toHaveProperty('disabled', true);
    await user.type(company(), '   ');
    expect(submit()).toHaveProperty('disabled', true);
    expect(create).not.toHaveBeenCalled();
  });

  it('keeps the input and shows the error when the server rejects', async () => {
    create.mockResolvedValue({ ok: false, error: t.optionNotFound });
    const user = setup();
    await user.type(company(), 'A社');
    await user.click(submit());
    const notice = await screen.findByText(t.optionNotFound);
    // 表單會捲動：錯誤要在最後一個欄位之後、按鈕旁邊，按「追加」的人才看得到
    const memo = screen.getByLabelText(t.columns.memo);
    expect(memo.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(onCreated).not.toHaveBeenCalled();
    expect(company()).toHaveProperty('value', 'A社');
  });

  it('disables submit while sending', async () => {
    create.mockReturnValue(new Promise<RowResult>(() => {}));
    const user = setup();
    await user.type(company(), 'A社');
    await user.click(submit());
    expect(screen.getByRole('button', { name: d.submitting })).toHaveProperty('disabled', true);
    await user.click(screen.getByRole('button', { name: d.submitting }));
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('closes on cancel and Escape', async () => {
    const user = setup();
    await user.click(screen.getByRole('button', { name: d.cancel }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('Escape closes an open menu first, not the dialog', async () => {
    const user = setup();
    await user.type(company(), 'A社');
    await user.click(screen.getByRole('button', { name: t.columns.status }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });
});
