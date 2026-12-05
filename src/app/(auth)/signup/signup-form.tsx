'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { Button, Field, Input, Notice } from '@/components/ui';
import { submittedValues } from '@/lib/action-result';
import { signUp } from '@/lib/auth/client-auth';
import { ja } from '@/messages/ja';
import { GoogleLoginSection } from '../google-button';

export function SignupForm() {
  const [state, formAction, pending] = useActionState(signUp, null);

  if (state?.ok) {
    return <Notice tone="success">{state.message}</Notice>;
  }

  return (
    <div className="space-y-5">
      <form action={formAction} className="space-y-4">
        <Field label={ja.auth.email}>
          <Input
            name="email"
            type="email"
            autoComplete="email"
            defaultValue={submittedValues(state)?.email}
            required
          />
        </Field>
        <Field label={ja.auth.password} hint={ja.auth.passwordHint}>
          <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
        </Field>

        {state && !state.ok && <Notice tone="error">{state.error}</Notice>}

        <Button type="submit" disabled={pending} className="w-full">
          {ja.auth.signup}
        </Button>
      </form>

      <GoogleLoginSection />

      <p className="text-center text-sm">
        {ja.auth.haveAccount}：
        <Link href="/login" className="font-medium underline">
          {ja.auth.login}
        </Link>
      </p>
    </div>
  );
}
