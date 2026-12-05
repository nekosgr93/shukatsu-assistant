import Link from 'next/link';
import { UserMenu } from '@/components/app-shell/user-menu';
import { ConfirmDeleteForm } from '@/components/confirm-delete-form';
import { Card } from '@/components/ui';
import { deleteAccount } from '@/lib/profile/actions';
import { ACCOUNT_DELETE_CONFIRMATION, supportedTimezones } from '@/lib/profile/schemas';
import { getProfile } from '@/lib/workspaces/queries';
import { ja } from '@/messages/ja';
import { ProfileForm } from './profile-form';

export default async function ProfileSettingsPage() {
  const profile = await getProfile();

  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b border-stone-200 bg-white px-6 py-3">
        <Link href="/" className="text-sm font-semibold">
          ← {ja.appName}
        </Link>
        <UserMenu displayName={profile.display_name} />
      </header>
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-10">
        <h1 className="text-xl font-semibold">{ja.profile.title}</h1>

        <Card>
          <ProfileForm profile={profile} timezones={supportedTimezones()} />
        </Card>

        <Card title={ja.profile.deleteSection} className="border-red-200">
          <p className="mb-4 text-sm text-stone-600">{ja.profile.deleteDescription}</p>
          <ConfirmDeleteForm
            expected={ACCOUNT_DELETE_CONFIRMATION}
            label={ja.profile.deleteConfirmLabel(ACCOUNT_DELETE_CONFIRMATION)}
            buttonLabel={ja.profile.deleteButton}
            action={deleteAccount}
          />
        </Card>
      </main>
    </div>
  );
}
