import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';
import { ja } from '@/messages/ja';

/** Google 登入失敗（含在同意畫面按取消）時，Better Auth 導向這裡。 */
export default function AuthErrorPage() {
  return (
    <AuthShell title={ja.auth.loginFailedTitle}>
      <p className="text-sm text-stone-700">{ja.auth.loginFailed}</p>
      <div className="mt-6 text-sm">
        <Link href="/login" className="font-medium underline">
          {ja.auth.backToLogin}
        </Link>
      </div>
    </AuthShell>
  );
}
