import { AuthShell } from '@/components/auth-shell';
import { redirectIfLoggedIn } from '@/lib/auth/require-user';
import { ja } from '@/messages/ja';
import { SignupForm } from './signup-form';

export default async function SignupPage() {
  await redirectIfLoggedIn();
  return (
    <AuthShell title={ja.auth.signupTitle}>
      <SignupForm />
    </AuthShell>
  );
}
