import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ja } from '@/messages/ja';
import { ProfileForm } from './profile-form';

vi.mock('@/lib/profile/actions', () => ({ updateProfile: vi.fn() }));

afterEach(cleanup);

const profile = {
  displayName: 'Neko',
  notifyEmail: 'neko@example.com',
  timezone: 'Asia/Tokyo',
  digestEnabled: true,
  digestTime: '20:00:00',
};

describe('ProfileForm', () => {
  it('picks the digest time with 24-hour selects and submits it as HH:MM', async () => {
    const { container } = render(<ProfileForm profile={profile} timezones={['Asia/Tokyo']} />);
    const group = within(screen.getByRole('group', { name: ja.profile.digestTime }));
    const hidden = () => (container.querySelector('input[name="digestTime"]') as HTMLInputElement).value;

    expect((group.getByLabelText(ja.common.hour) as HTMLSelectElement).value).toBe('20');
    expect(hidden()).toBe('20:00');
    await userEvent.selectOptions(group.getByLabelText(ja.common.hour), '07');
    await userEvent.selectOptions(group.getByLabelText(ja.common.minute), '35');
    expect(hidden()).toBe('07:35');
  });
});
