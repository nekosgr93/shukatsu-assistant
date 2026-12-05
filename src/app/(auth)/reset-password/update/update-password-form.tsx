'use client';

import { useRouter } from 'next/navigation';
import { useActionState } from 'react';
import { Button, Field, Input, Notice } from '@/components/ui';
import type { ActionResult } from '@/lib/action-result';
import { updatePassword } from '@/lib/auth/client-auth';
import { ja } from '@/messages/ja';

export function UpdatePasswordForm() {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(
    async (prev: ActionResult | null, formData: FormData) => {
      const result = await updatePassword(prev, formData);
      if (result.ok) {
        router.replace('/');
        router.refresh();
      }
      return result;
    },
    null,
  );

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
