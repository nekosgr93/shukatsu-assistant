import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';
import { ja } from '@/messages/ja';

export default function AuthErrorPage() {
  return (
    <AuthShell title={ja.auth.linkInvalidTitle}>
      <p className="text-sm text-stone-700">{ja.auth.linkInvalid}</p>
      <div className="mt-6 flex flex-col gap-2 text-sm">
        <Link href="/login" className="font-medium underline">
          {ja.auth.backToLogin}
        </Link>
        <Link href="/reset-password" className="font-medium underline">
          {ja.auth.requestNewReset}
        </Link>
      </div>
    </AuthShell>
  );
}
