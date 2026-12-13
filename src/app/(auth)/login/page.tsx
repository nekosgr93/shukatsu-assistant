import { AuthShell } from '@/components/auth-shell';
import { redirectIfLoggedIn } from '@/lib/auth/require-user';
import { ja } from '@/messages/ja';
import { GoogleLoginButton } from '../google-button';

export default async function LoginPage() {
  await redirectIfLoggedIn();
  return (
    <AuthShell title={ja.auth.loginTitle}>
      <GoogleLoginButton />
    </AuthShell>
  );
}
