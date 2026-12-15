import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ja } from '@/messages/ja';
import { TimeSelect } from './time-select';

const c = ja.common;
const optionValues = (name: string) =>
  within(screen.getByRole('combobox', { name }))
    .getAllByRole('option')
    .map((o) => (o as HTMLOptionElement).value);

afterEach(cleanup);

describe('TimeSelect', () => {
  it('offers 24-hour hours and 5-minute steps', () => {
    render(<TimeSelect value="13:05" onChange={() => {}} />);
    expect(optionValues(c.hour)).toEqual(Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0')));
    expect(optionValues(c.minute)).toEqual(Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0')));
    expect((screen.getByRole('combobox', { name: c.hour }) as HTMLSelectElement).value).toBe('13');
    expect((screen.getByRole('combobox', { name: c.minute }) as HTMLSelectElement).value).toBe('05');
  });

  it('keeps an existing minute that is off the 5-minute steps', () => {
    render(<TimeSelect value="10:07" onChange={() => {}} />);
    expect(optionValues(c.minute)).toContain('07');
    expect((screen.getByRole('combobox', { name: c.minute }) as HTMLSelectElement).value).toBe('07');
  });

  it('reports the new time when the hour or minute changes', async () => {
    const onChange = vi.fn();
    render(<TimeSelect value="09:30" onChange={onChange} />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: c.hour }), '18');
    expect(onChange).toHaveBeenLastCalledWith('18:30');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: c.minute }), '45');
    expect(onChange).toHaveBeenLastCalledWith('09:45');
  });

  it('submits the value under the given name', () => {
    const { container } = render(<TimeSelect name="digestTime" value="20:00" onChange={() => {}} />);
    expect((container.querySelector('input[name="digestTime"]') as HTMLInputElement).value).toBe('20:00');
  });
});
