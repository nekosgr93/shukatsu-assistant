'use client';

import { useActionState, useState } from 'react';
import { Button, Field, Input, Notice, Select } from '@/components/ui';
import { submittedValues } from '@/lib/action-result';
import { updateProfile } from '@/lib/profile/actions';
import { ja } from '@/messages/ja';

export function ProfileForm({
  profile,
  timezones,
}: {
  profile: {
    display_name: string;
    notify_email: string;
    timezone: string;
    digest_enabled: boolean;
    digest_time: string;
  };
  timezones: string[];
}) {
  const [state, formAction, pending] = useActionState(updateProfile, null);
  const [digestEnabled, setDigestEnabled] = useState(profile.digest_enabled);
  // 失敗時顯示剛才送出的值；成功時顯示伺服器重新讀取的儲存值。
  const values = submittedValues(state);

  return (
    <form action={formAction} className="space-y-4">
      <Field label={ja.profile.displayName}>
        <Input name="displayName" defaultValue={values?.displayName ?? profile.display_name} maxLength={50} />
      </Field>
      <Field label={ja.profile.notifyEmail}>
        <Input
          name="notifyEmail"
          type="email"
          defaultValue={values?.notifyEmail ?? profile.notify_email}
          required
        />
      </Field>
      <Field label={ja.profile.timezone}>
        <Select name="timezone" defaultValue={values?.timezone ?? profile.timezone}>
          {timezones.map((tz) => (
            <option key={tz} value={tz}>
              {tz}
            </option>
          ))}
        </Select>
      </Field>

      <fieldset className="space-y-3 rounded-md border border-stone-200 p-4">
        <legend className="px-1 text-sm font-medium text-stone-700">{ja.profile.digestSection}</legend>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="digestEnabled"
            checked={digestEnabled}
            onChange={(e) => setDigestEnabled(e.target.checked)}
            className="h-4 w-4"
          />
          {ja.profile.digestEnabled}
        </label>
        <Field label={ja.profile.digestTime}>
          <Input
            name="digestTime"
            type="time"
            step={300}
            defaultValue={values?.digestTime ?? profile.digest_time.slice(0, 5)}
            className="w-32"
            required
          />
        </Field>
      </fieldset>

      {state && <Notice tone={state.ok ? 'success' : 'error'}>{state.ok ? state.message : state.error}</Notice>}
      <Button type="submit" disabled={pending}>
        {pending ? ja.common.saving : ja.common.save}
      </Button>
    </form>
  );
}
