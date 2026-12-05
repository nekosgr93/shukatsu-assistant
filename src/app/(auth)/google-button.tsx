'use client';

import { useActionState } from 'react';
import { Button, Notice } from '@/components/ui';
import { signInWithGoogle } from '@/lib/auth/client-auth';
import { ja } from '@/messages/ja';

/**
 * Google 登入按鈕。在 Supabase 啟用 Google provider 之前，
 * 按下去只會看到 Supabase 的錯誤頁，所以由 NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true 才顯示。
 */
export const googleAuthEnabled = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === 'true';

export function GoogleLoginSection() {
  const [state, formAction, pending] = useActionState(signInWithGoogle, null);

  if (!googleAuthEnabled) return null;

  return (
    <>
      <div className="flex items-center gap-3 text-xs text-stone-400">
        <span className="h-px flex-1 bg-stone-200" />
        {ja.auth.or}
        <span className="h-px flex-1 bg-stone-200" />
      </div>
      <form action={formAction} className="space-y-2">
        <Button type="submit" variant="secondary" disabled={pending} className="w-full">
          {ja.auth.googleLogin}
        </Button>
        {state && !state.ok && <Notice tone="error">{state.error}</Notice>}
      </form>
    </>
  );
}
