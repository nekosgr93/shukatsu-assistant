import { AuthShell } from '@/components/auth-shell';
import { ja } from '@/messages/ja';
import { ResetRequestForm } from './reset-request-form';

export default function ResetPasswordPage() {
  return (
    <AuthShell title={ja.auth.resetTitle}>
      <ResetRequestForm />
    </AuthShell>
  );
}
