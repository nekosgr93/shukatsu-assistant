'use client';

import { useActionState, useState } from 'react';
import { TimeSelect } from '@/components/time-select';
import { Button, Field, Input, Notice, Select } from '@/components/ui';
import { submittedValues } from '@/lib/action-result';
import { updateProfile } from '@/lib/profile/actions';
import { ja } from '@/messages/ja';

export function ProfileForm({
  profile,
  timezones,
}: {
  profile: {
    displayName: string;
    notifyEmail: string;
    timezone: string;
    digestEnabled: boolean;
    digestTime: string;
  };
  timezones: string[];
}) {
  const [state, formAction, pending] = useActionState(updateProfile, null);
  const [digestEnabled, setDigestEnabled] = useState(profile.digestEnabled);
  // 下拉是受控的，送出後不會被 React 重設，失敗時也保留剛才選的時間。
  const [digestTime, setDigestTime] = useState(profile.digestTime.slice(0, 5));
  // 失敗時顯示剛才送出的值；成功時顯示伺服器重新讀取的儲存值。
  const values = submittedValues(state);

  return (
    <form action={formAction} className="space-y-4">
      <Field label={ja.profile.displayName}>
        <Input name="displayName" defaultValue={values?.displayName ?? profile.displayName} maxLength={50} />
      </Field>
      <Field label={ja.profile.notifyEmail}>
        <Input
          name="notifyEmail"
          type="email"
          defaultValue={values?.notifyEmail ?? profile.notifyEmail}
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
        <div role="group" aria-label={ja.profile.digestTime} className="space-y-1">
          <span className="block text-sm font-medium text-stone-700">{ja.profile.digestTime}</span>
          <TimeSelect name="digestTime" value={digestTime} onChange={setDigestTime} />
        </div>
      </fieldset>

      {state && <Notice tone={state.ok ? 'success' : 'error'}>{state.ok ? state.message : state.error}</Notice>}
      <Button type="submit" disabled={pending}>
        {pending ? ja.common.saving : ja.common.save}
      </Button>
    </form>
  );
}
