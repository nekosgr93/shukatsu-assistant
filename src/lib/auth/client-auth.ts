'use client';

import type { AuthError } from '@supabase/supabase-js';
import { firstIssue, pickValues, type ActionResult } from '@/lib/action-result';
import { createBrowserClient } from '@/lib/supabase/browser';
import { ja } from '@/messages/ja';
import { newPasswordSchema, resetRequestSchema, signInSchema, signUpSchema } from './schemas';

/*
 * Auth 操作直接從瀏覽器呼叫 Supabase（官方範本的做法）。
 * 這樣 Supabase Auth 看到的是使用者自己的 IP，頻率限制才會以每個使用者計算；
 * 若改由 Next 伺服器代為呼叫，所有人都會被算成伺服器的同一個 IP。
 * session 由 @supabase/ssr 寫進 cookie，伺服器端可以照常讀取。
 *
 * 失敗時把 Email 帶回去（values），表單重設後不用重打；密碼不帶回。
 */

const siteUrl = () => process.env.NEXT_PUBLIC_SITE_URL ?? window.location.origin;
const EMAIL_ONLY = ['email'] as const;

function isRateLimited(error: AuthError) {
  return (
    error.status === 429 ||
    error.code === 'over_request_rate_limit' ||
    error.code === 'over_email_send_rate_limit'
  );
}

export async function signUp(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const values = pickValues(formData, EMAIL_ONLY);
  const parsed = signUpSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error), values };

  const { error } = await createBrowserClient().auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: `${siteUrl()}/auth/confirm` },
  });

  if (error) {
    if (isRateLimited(error)) return { ok: false, error: ja.auth.rateLimited, values };
    if (error.code === 'weak_password') return { ok: false, error: ja.auth.weakPassword, values };
    return { ok: false, error: ja.common.unexpectedError, values };
  }

  // 已註冊的 Email 會拿到 Supabase 的「假成功」，同樣顯示這則訊息，不透露帳號是否存在。
  return { ok: true, message: ja.auth.checkInbox };
}

/** 成功時回傳 ok，由呼叫端負責導向。 */
export async function signIn(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const values = pickValues(formData, EMAIL_ONLY);
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: ja.auth.invalidCredentials, values };

  const { error } = await createBrowserClient().auth.signInWithPassword(parsed.data);

  if (error) {
    if (error.code === 'email_not_confirmed') {
      return { ok: false, error: ja.auth.emailNotConfirmed, needsVerification: true, values };
    }
    if (isRateLimited(error)) return { ok: false, error: ja.auth.rateLimited, values };
    return { ok: false, error: ja.auth.invalidCredentials, values };
  }

  return { ok: true };
}

export async function resendVerification(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = resetRequestSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const { error } = await createBrowserClient().auth.resend({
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
  const values = pickValues(formData, EMAIL_ONLY);
  const parsed = resetRequestSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error), values };

  const { error } = await createBrowserClient().auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${siteUrl()}/auth/confirm?type=recovery&next=/reset-password/update`,
  });

  if (error && isRateLimited(error)) return { ok: false, error: ja.auth.rateLimited, values };
  // Email 不存在也回傳相同訊息。
  return { ok: true, message: ja.auth.resetSent };
}

/**
 * 成功時回傳 ok，由呼叫端負責導向。
 * Supabase 開啟了 require_current_password：只有從重設信連結進來的 session 能改密碼，
 * 一般登入的 session 會收到 current_password_required。
 */
export async function updatePassword(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = newPasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };

  const { error } = await createBrowserClient().auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === 'current_password_required') {
      return { ok: false, error: ja.auth.recoveryLinkRequired };
    }
    if (error.code === 'weak_password' || error.code === 'same_password') {
      return { ok: false, error: ja.auth.weakPassword };
    }
    if (isRateLimited(error)) return { ok: false, error: ja.auth.rateLimited };
    if (error.status === 401 || error.code === 'session_not_found') {
      return { ok: false, error: ja.auth.sessionExpired };
    }
    return { ok: false, error: ja.common.unexpectedError };
  }

  return { ok: true, message: ja.auth.passwordUpdated };
}

/** 成功時瀏覽器會被導向 Google，不會回到這裡。 */
export async function signInWithGoogle(): Promise<ActionResult> {
  const { error } = await createBrowserClient().auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${siteUrl()}/auth/callback` },
  });

  if (error) return { ok: false, error: ja.common.unexpectedError };
  return { ok: true };
}
