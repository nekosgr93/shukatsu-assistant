import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeStatus } from '@/lib/applications/actions';
import { createEvent, deleteEvent, updateEvent } from '@/lib/events/actions';
import type { CalendarEvent, EventResult } from '@/lib/events/types';
import { ja } from '@/messages/ja';
import { CalendarView } from './calendar-view';

vi.mock('@/lib/events/actions', () => ({ createEvent: vi.fn(), updateEvent: vi.fn(), deleteEvent: vi.fn() }));
vi.mock('@/lib/applications/actions', () => ({ changeStatus: vi.fn() }));
const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const create = vi.mocked(createEvent);
const update = vi.mocked(updateEvent);
const del = vi.mocked(deleteEvent);
const change = vi.mocked(changeStatus);

const f = ja.events.form;

const event: CalendarEvent = {
  id: 'e1',
  kind: 'first',
  applicationId: 'app1',
  company: 'A社',
  counterpart: '',
  startsAt: '2026-12-09T01:00:00.000Z',
  endsAt: '2026-12-09T02:00:00.000Z',
  format: 'online',
  location: 'https://meet.example/x',
  note: '面接官：田中',
};

beforeEach(() => {
  create.mockResolvedValue({ ok: true, event });
  update.mockResolvedValue({ ok: true, event });
  del.mockResolvedValue({ ok: true });
  change.mockResolvedValue({ ok: true, rows: [] });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

function setup({ events = [] as CalendarEvent[], readOnly = false } = {}) {
  render(
    <CalendarView
      workspaceId="w"
      readOnly={readOnly}
      timezone="Asia/Tokyo"
      today="2026-12-08"
      view="week"
      date="2026-12-09"
      events={events}
      applications={[
        { id: 'app1', company: 'A社', jobTitle: 'エンジニア' },
        { id: 'app2', company: 'B社', jobTitle: '' },
      ]}
    />,
  );
}

const dialog = () => screen.getByRole('dialog', { name: f.createTitle });
const field = (name: string) => within(screen.getByRole('dialog')).getByLabelText(name) as HTMLInputElement;

/** 應募選擇器的按鈕：名稱是「応募 + 目前選的項目」。 */
const picker = () => within(screen.getByRole('dialog')).getByRole('button', { name: new RegExp(`^${f.application}`) });
const optionNames = () =>
  within(screen.getByRole('listbox'))
    .getAllByRole('option')
    .map((o) => o.textContent);

async function openCreateAt(slot = '12/9 10:00') {
  await userEvent.click(screen.getByRole('button', { name: slot }));
  return dialog();
}

/** 開始／終了：日期欄位＋時、分兩個下拉（24 小時制）。回傳 'YYYY-MM-DDTHH:MM'。 */
function when(label: string): string {
  const g = within(within(screen.getByRole('dialog')).getByRole('group', { name: label }));
  const v = (name: string) => (g.getByLabelText(name) as HTMLInputElement | HTMLSelectElement).value;
  return `${v(ja.common.date)}T${v(ja.common.hour)}:${v(ja.common.minute)}`;
}

/** 日期用 change（瀏覽器只在值完整時送出），時、分用下拉選取。 */
async function setWhen(label: string, value: string) {
  const g = within(within(screen.getByRole('dialog')).getByRole('group', { name: label }));
  const [date, time] = value.split('T');
  if ((g.getByLabelText(ja.common.date) as HTMLInputElement).value !== date) {
    fireEvent.change(g.getByLabelText(ja.common.date), { target: { value: date } });
  }
  await userEvent.selectOptions(g.getByLabelText(ja.common.hour), time.slice(0, 2));
  await userEvent.selectOptions(g.getByLabelText(ja.common.minute), time.slice(3, 5));
}

describe('creating an event', () => {
  it('fills the clicked time and one hour later', async () => {
    setup();
    await openCreateAt();
    expect(when(f.start)).toBe('2026-12-09T10:00');
    expect(when(f.end)).toBe('2026-12-09T11:00');
  });

  it('moves the end with the start, keeping the length', async () => {
    setup();
    await openCreateAt();
    await setWhen(f.start, '2026-12-09T13:00');
    expect(when(f.end)).toBe('2026-12-09T14:00');
    await setWhen(f.end, '2026-12-09T15:30');
    await setWhen(f.start, '2026-12-09T14:00');
    expect(when(f.end)).toBe('2026-12-09T16:30');
  });

  it('sends the input, with the application optional', async () => {
    setup();
    await openCreateAt();
    await userEvent.selectOptions(field(f.kind), ja.events.kinds.agent);
    await userEvent.type(field(f.counterpart), '  doda 山田さん ');
    await userEvent.click(screen.getByRole('button', { name: f.save }));
    expect(create).toHaveBeenCalledWith('w', {
      kind: 'agent',
      applicationId: null,
      counterpart: 'doda 山田さん',
      start: '2026-12-09T10:00',
      end: '2026-12-09T11:00',
      format: null,
      location: '',
      note: '',
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(refresh).toHaveBeenCalled();
  });

  it('searches applications by company or job title inside the picker', async () => {
    setup();
    await openCreateAt();
    await userEvent.click(picker());
    const search = screen.getByRole('combobox', { name: f.applicationSearch });
    expect(document.activeElement).toBe(search);
    expect(optionNames()).toEqual([f.noApplication, 'A社（エンジニア）', 'B社']);
    await userEvent.type(search, 'エンジ');
    expect(optionNames()).toEqual([f.noApplication, 'A社（エンジニア）']);
    await userEvent.clear(search);
    await userEvent.type(search, 'b');
    expect(optionNames()).toEqual([f.noApplication, 'B社']);
    await userEvent.clear(search);
    await userEvent.type(search, 'zzz');
    expect(optionNames()).toEqual([f.noApplication]);
    expect(screen.getByText(f.applicationNoMatch)).toBeTruthy();
  });

  it('picks the first match with Enter, without submitting the form', async () => {
    setup();
    await openCreateAt();
    await userEvent.click(picker());
    await userEvent.type(screen.getByRole('combobox', { name: f.applicationSearch }), 'B{Enter}');
    expect(create).not.toHaveBeenCalled();
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(picker().textContent).toContain('B社');
    expect(document.activeElement).toBe(picker());
    await userEvent.click(screen.getByRole('button', { name: f.save }));
    expect(create.mock.calls[0][1].applicationId).toBe('app2');
  });

  it('moves through the options with the arrow keys', async () => {
    setup();
    await openCreateAt();
    await userEvent.click(picker());
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}{Enter}');
    expect(picker().textContent).toContain('A社（エンジニア）');
  });

  it('closes the picker with Escape but keeps the form open', async () => {
    setup();
    await openCreateAt();
    await userEvent.click(picker());
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(dialog()).toBeTruthy();
    expect(document.activeElement).toBe(picker());
  });

  it('closes the picker when clicking elsewhere in the form', async () => {
    setup();
    await openCreateAt();
    await userEvent.click(picker());
    await userEvent.click(field(f.note));
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('does not close when clicking outside, so typed values are kept', async () => {
    setup();
    await openCreateAt();
    await userEvent.type(field(f.note), 'メモ');
    await userEvent.click(dialog().previousElementSibling as HTMLElement);
    expect(field(f.note).value).toBe('メモ');
  });

  it('keeps the dialog and the values when saving fails', async () => {
    create.mockResolvedValue({ ok: false, error: 'だめ' });
    setup();
    await openCreateAt();
    await userEvent.type(field(f.note), 'メモ');
    await userEvent.click(screen.getByRole('button', { name: f.save }));
    expect(within(dialog()).getByRole('alert').textContent).toBe('だめ');
    expect(field(f.note).value).toBe('メモ');
  });
});

describe('status prompt', () => {
  const suggested: EventResult = {
    ok: true,
    event,
    suggestion: { applicationId: 'app1', option: { id: 'opt1', label: '一次面接', stage: 2, color: 'purple', sortOrder: 40 } },
  };

  it('changes the status only when confirmed', async () => {
    create.mockResolvedValue(suggested);
    setup();
    await openCreateAt();
    await userEvent.click(screen.getByRole('button', { name: f.save }));
    const prompt = screen.getByRole('alertdialog');
    expect(prompt.textContent).toContain(ja.events.statusPrompt('一次面接'));
    await userEvent.click(within(prompt).getByRole('button', { name: ja.events.statusChange }));
    expect(change).toHaveBeenCalledWith('w', ['app1'], 'opt1');
    expect(screen.getByRole('status').textContent).toBe(ja.events.statusChanged);
  });

  it('does nothing when declined', async () => {
    create.mockResolvedValue(suggested);
    setup();
    await openCreateAt();
    await userEvent.click(screen.getByRole('button', { name: f.save }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: ja.events.statusKeep }));
    expect(change).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('event card', () => {
  const openCard = async () => userEvent.click(screen.getByRole('button', { name: '10:00 A社｜一次面接' }));

  it('shows the details and links to the application', async () => {
    setup({ events: [event] });
    await openCard();
    const card = screen.getByRole('dialog', { name: 'A社｜一次面接' });
    expect(card.textContent).toContain('面接官：田中');
    expect(within(card).getByRole('link', { name: 'https://meet.example/x' })).toBeTruthy();
    expect(within(card).getByRole('link', { name: ja.events.openApplication }).getAttribute('href')).toBe(
      '/workspaces/w/applications?app=app1',
    );
  });

  it('has no application link without an application', async () => {
    setup({ events: [{ ...event, applicationId: null, company: null, counterpart: 'doda' }] });
    await userEvent.click(screen.getByRole('button', { name: '10:00 doda｜一次面接' }));
    expect(screen.queryByRole('link', { name: ja.events.openApplication })).toBeNull();
  });

  it('shows the counterpart (e.g. the interviewer) under the title', async () => {
    setup({ events: [{ ...event, counterpart: '田中さん' }] });
    await openCard();
    const card = screen.getByRole('dialog', { name: 'A社｜一次面接' });
    expect(within(card).getByText(`${f.counterpart}：田中さん`)).toBeTruthy();
  });

  it('shows no counterpart line when it is empty or already the title', async () => {
    setup({ events: [event, { ...event, id: 'e2', startsAt: '2026-12-09T03:00:00.000Z', endsAt: '2026-12-09T04:00:00.000Z', applicationId: null, company: null, counterpart: 'doda' }] });
    await openCard();
    expect(screen.getByRole('dialog').textContent).not.toContain(`${f.counterpart}：`);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: '12:00 doda｜一次面接' }));
    expect(screen.getByRole('dialog').textContent).not.toContain(`${f.counterpart}：`);
  });

  it('closes with Escape', async () => {
    setup({ events: [event] });
    await openCard();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('edits with the current values', async () => {
    setup({ events: [event] });
    await openCard();
    await userEvent.click(screen.getByRole('button', { name: ja.events.edit }));
    expect(screen.getByRole('dialog', { name: f.editTitle })).toBeTruthy();
    expect(when(f.start)).toBe('2026-12-09T10:00');
    expect(picker().textContent).toContain('A社（エンジニア）');
    await userEvent.click(screen.getByRole('button', { name: f.save }));
    expect(update).toHaveBeenCalledWith(
      'w',
      'e1',
      expect.objectContaining({ kind: 'first', applicationId: 'app1', format: 'online', note: '面接官：田中' }),
    );
  });

  it('unlinks the application by choosing なし', async () => {
    setup({ events: [event] });
    await openCard();
    await userEvent.click(screen.getByRole('button', { name: ja.events.edit }));
    await userEvent.click(picker());
    expect(screen.getByRole('option', { name: 'A社（エンジニア）' }).getAttribute('aria-selected')).toBe('true');
    await userEvent.click(screen.getByRole('option', { name: f.noApplication }));
    expect(picker().textContent).toContain(f.noApplication);
    await userEvent.click(screen.getByRole('button', { name: f.save }));
    expect(update.mock.calls[0][2].applicationId).toBeNull();
  });

  it('deletes only after confirming', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    setup({ events: [event] });
    await openCard();
    await userEvent.click(screen.getByRole('button', { name: ja.events.delete }));
    expect(del).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    await userEvent.click(screen.getByRole('button', { name: ja.events.delete }));
    expect(del).toHaveBeenCalledWith('w', 'e1');
    expect(refresh).toHaveBeenCalled();
  });

  it('is read-only in an archived workspace', async () => {
    setup({ events: [event], readOnly: true });
    await openCard();
    expect(screen.queryByRole('button', { name: ja.events.edit })).toBeNull();
    expect(screen.queryByRole('button', { name: ja.events.delete })).toBeNull();
  });
});
