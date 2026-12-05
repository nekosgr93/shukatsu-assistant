'use client';

import { useActionState } from 'react';
import { Button, Field, Input, Notice } from '@/components/ui';
import { updatePassword } from '@/lib/auth/actions';
import { ja } from '@/messages/ja';

export function UpdatePasswordForm() {
  const [state, formAction, pending] = useActionState(updatePassword, null);

  return (
    <form action={formAction} className="space-y-4">
      <Field label={ja.auth.newPassword} hint={ja.auth.passwordHint}>
        <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <Field label={ja.auth.passwordConfirm}>
        <Input name="passwordConfirm" type="password" autoComplete="new-password" required />
      </Field>
      {state && !state.ok && <Notice tone="error">{state.error}</Notice>}
      <Button type="submit" disabled={pending} className="w-full">
        {ja.auth.updatePasswordSubmit}
      </Button>
    </form>
  );
}
