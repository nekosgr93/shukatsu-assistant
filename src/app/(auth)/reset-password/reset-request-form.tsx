'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { Button, Field, Input, Notice } from '@/components/ui';
import { submittedValues } from '@/lib/action-result';
import { requestPasswordReset } from '@/lib/auth/client-auth';
import { ja } from '@/messages/ja';

export function ResetRequestForm() {
  const [state, formAction, pending] = useActionState(requestPasswordReset, null);

  return (
    <div className="space-y-5">
      {state?.ok ? (
        <Notice tone="success">{state.message}</Notice>
      ) : (
        <form action={formAction} className="space-y-4">
          <p className="text-sm text-stone-600">{ja.auth.resetDescription}</p>
          <Field label={ja.auth.email}>
            <Input
              name="email"
              type="email"
              autoComplete="email"
              defaultValue={submittedValues(state)?.email}
              required
            />
          </Field>
          {state && !state.ok && <Notice tone="error">{state.error}</Notice>}
          <Button type="submit" disabled={pending} className="w-full">
            {ja.auth.resetSubmit}
          </Button>
        </form>
      )}
      <p className="text-center text-sm">
        <Link href="/login" className="underline">
          {ja.auth.backToLogin}
        </Link>
      </p>
    </div>
  );
}
