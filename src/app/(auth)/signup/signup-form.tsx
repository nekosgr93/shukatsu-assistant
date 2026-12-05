'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { Button, Field, Input, Notice } from '@/components/ui';
import { signInWithGoogle, signUp } from '@/lib/auth/client-auth';
import { ja } from '@/messages/ja';

export function SignupForm() {
  const [state, formAction, pending] = useActionState(signUp, null);
  const [googleState, googleAction, googlePending] = useActionState(signInWithGoogle, null);

  if (state?.ok) {
    return <Notice tone="success">{state.message}</Notice>;
  }

  return (
    <div className="space-y-5">
      <form action={formAction} className="space-y-4">
        <Field label={ja.auth.email}>
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label={ja.auth.password} hint={ja.auth.passwordHint}>
          <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
        </Field>

        {state && !state.ok && <Notice tone="error">{state.error}</Notice>}

        <Button type="submit" disabled={pending} className="w-full">
          {ja.auth.signup}
        </Button>
      </form>

      <div className="flex items-center gap-3 text-xs text-stone-400">
        <span className="h-px flex-1 bg-stone-200" />
        {ja.auth.or}
        <span className="h-px flex-1 bg-stone-200" />
      </div>

      <form action={googleAction} className="space-y-2">
        <Button type="submit" variant="secondary" disabled={googlePending} className="w-full">
          {ja.auth.googleLogin}
        </Button>
        {googleState && !googleState.ok && <Notice tone="error">{googleState.error}</Notice>}
      </form>

      <p className="text-center text-sm">
        {ja.auth.haveAccount}：
        <Link href="/login" className="font-medium underline">
          {ja.auth.login}
        </Link>
      </p>
    </div>
  );
}
