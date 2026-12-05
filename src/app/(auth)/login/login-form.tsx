'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { Button, Field, Input, Notice } from '@/components/ui';
import { resendVerification, signIn, signInWithGoogle } from '@/lib/auth/actions';
import { ja } from '@/messages/ja';

export function LoginForm() {
  const [state, formAction, pending] = useActionState(signIn, null);
  const [resendState, resendAction, resending] = useActionState(resendVerification, null);
  const [googleState, googleAction, googlePending] = useActionState(signInWithGoogle, null);

  const unverifiedEmail = state && !state.ok && state.needsVerification ? state.email : undefined;

  return (
    <div className="space-y-5">
      <form action={formAction} className="space-y-4">
        <Field label={ja.auth.email}>
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label={ja.auth.password}>
          <Input name="password" type="password" autoComplete="current-password" required />
        </Field>

        {state && !state.ok && <Notice tone="error">{state.error}</Notice>}

        <Button type="submit" disabled={pending} className="w-full">
          {ja.auth.login}
        </Button>
      </form>

      {unverifiedEmail && (
        <form action={resendAction} className="space-y-2">
          <input type="hidden" name="email" value={unverifiedEmail} />
          <Button type="submit" variant="secondary" disabled={resending} className="w-full">
            {ja.auth.resendVerification}
          </Button>
          {resendState && (
            <Notice tone={resendState.ok ? 'success' : 'error'}>
              {resendState.ok ? resendState.message : resendState.error}
            </Notice>
          )}
        </form>
      )}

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

      <div className="space-y-1 text-center text-sm">
        <p>
          <Link href="/reset-password" className="text-stone-600 underline">
            {ja.auth.forgotPassword}
          </Link>
        </p>
        <p>
          {ja.auth.noAccount}：
          <Link href="/signup" className="font-medium underline">
            {ja.auth.signup}
          </Link>
        </p>
      </div>
    </div>
  );
}
