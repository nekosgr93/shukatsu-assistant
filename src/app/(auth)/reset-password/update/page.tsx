import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth-shell';
import { createClient } from '@/lib/supabase/server';
import { ja } from '@/messages/ja';
import { UpdatePasswordForm } from './update-password-form';

/** 從密碼重設信的連結進來時，/auth/confirm 已經建立了 session。 */
export default async function UpdatePasswordPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/auth/error');

  return (
    <AuthShell title={ja.auth.updatePasswordTitle}>
      <UpdatePasswordForm />
    </AuthShell>
  );
}
