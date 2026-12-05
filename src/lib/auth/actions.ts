'use server';

import type { AuthError } from '@supabase/supabase-js';
import { redirect } from 'next/navigation';
import { firstIssue, type ActionResult } from '@/lib/action-result';
import { createClient } from '@/lib/supabase/server';
import { ja } from '@/messages/ja';
import { newPasswordSchema, resetRequestSchema, signInSchema, signUpSchema } from './schemas';

const siteUrl = () => process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

function isRateLimited(error: AuthError) {
  return (
    error.status === 429 ||
    error.code === 'over_request_rate_limit' ||
    error.code === 'over_email_send_rate_limit'
  );
}

export async function signUp(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = signUpSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: `${siteUrl()}/auth/confirm` },
  });

  if (error) {
    if (isRateLimited(error)) return { ok: false, error: ja.auth.rateLimited };
    if (error.code === 'weak_password') return { ok: false, error: ja.auth.weakPassword };
    return { ok: false, error: ja.common.unexpectedError };
  }

  // 已註冊的 Email 會拿到 Supabase 的「假成功」，同樣顯示這則訊息，不透露帳號是否存在。
  return { ok: true, message: ja.auth.checkInbox };
}

export async function signIn(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: ja.auth.invalidCredentials };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    if (error.code === 'email_not_confirmed') {
      return {
        ok: false,
        error: ja.auth.emailNotConfirmed,
        needsVerification: true,
        email: parsed.data.email,
      };
    }
    if (isRateLimited(error)) return { ok: false, error: ja.auth.rateLimited };
    return { ok: false, error: ja.auth.invalidCredentials };
  }

  redirect('/');
}

export async function resendVerification(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = resetRequestSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: parsed.data.email,
    options: { emailRedirectTo: `${siteUrl()}/auth/confirm` },
  });

  if (error && isRateLimited(error)) return { ok: false, error: ja.auth.rateLimited };
  return { ok: true, message: ja.auth.verificationResent };
}

export async function requestPasswordReset(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = resetRequestSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${siteUrl()}/auth/confirm?type=recovery&next=/reset-password/update`,
  });

  if (error && isRateLimited(error)) return { ok: false, error: ja.auth.rateLimited };
  // Email 不存在也回傳相同訊息。
  return { ok: true, message: ja.auth.resetSent };
}

export async function updatePassword(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = newPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/auth/error');

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === 'weak_password' || error.code === 'same_password') {
      return { ok: false, error: ja.auth.weakPassword };
    }
    if (isRateLimited(error)) return { ok: false, error: ja.auth.rateLimited };
    return { ok: false, error: ja.common.unexpectedError };
  }

  redirect('/');
}

export async function signInWithGoogle(): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${siteUrl()}/auth/callback` },
  });

  if (error || !data.url) return { ok: false, error: ja.common.unexpectedError };
  redirect(data.url);
}

/** 只登出目前這個裝置。 */
export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: 'local' });
  redirect('/login');
}
