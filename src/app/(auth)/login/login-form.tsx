'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useActionState } from 'react';
import { Button, Field, Input, Notice } from '@/components/ui';
import { submittedValues, type ActionResult } from '@/lib/action-result';
import { resendVerification, signIn } from '@/lib/auth/client-auth';
import { ja } from '@/messages/ja';
import { GoogleLoginSection } from '../google-button';

export function LoginForm() {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(
    async (prev: ActionResult | null, formData: FormData) => {
      const result = await signIn(prev, formData);
      if (result.ok) {
        // session 已寫進 cookie；refresh 讓伺服器元件用新的登入狀態重新渲染。
        router.replace('/');
        router.refresh();
      }
      return result;
    },
    null,
  );
  const [resendState, resendAction, resending] = useActionState(resendVerification, null);

  const values = submittedValues(state);
  const unverifiedEmail = state && !state.ok && state.needsVerification ? values?.email : undefined;

  return (
    <div className="space-y-5">
      <form action={formAction} className="space-y-4">
        <Field label={ja.auth.email}>
          <Input name="email" type="email" autoComplete="email" defaultValue={values?.email} required />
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

      <GoogleLoginSection />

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
