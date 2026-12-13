'use client';

import { useState } from 'react';
import { Button, Notice } from '@/components/ui';
import { authClient } from '@/lib/auth/auth-client';
import { ja } from '@/messages/ja';

/** Google 登入按鈕。成功時瀏覽器會被導向 Google，登入完成後回到首頁。 */
export function GoogleLoginButton() {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signIn() {
    setPending(true);
    setFailed(false);
    const { error } = await authClient.signIn.social({
      provider: 'google',
      callbackURL: '/',
      errorCallbackURL: '/auth/error',
    });
    if (error) {
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button type="button" disabled={pending} onClick={signIn} className="w-full">
        {ja.auth.googleLogin}
      </Button>
      {failed && <Notice tone="error">{ja.common.unexpectedError}</Notice>}
    </div>
  );
}
