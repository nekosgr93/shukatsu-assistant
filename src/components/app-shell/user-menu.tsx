import Link from 'next/link';
import { signOut } from '@/lib/auth/actions';
import { ja } from '@/messages/ja';

/** 右上角的個人選單。 */
export function UserMenu({ displayName }: { displayName: string }) {
  return (
    <details className="relative">
      <summary className="cursor-pointer list-none rounded-md px-3 py-1.5 text-sm text-stone-700 hover:bg-stone-100">
        {displayName || ja.nav.profileSettings} ▾
      </summary>
      <div className="absolute right-0 z-20 mt-1 w-44 rounded-md border border-stone-200 bg-white py-1 shadow-lg">
        <Link href="/settings" className="block px-4 py-2 text-sm hover:bg-stone-100">
          {ja.nav.profileSettings}
        </Link>
        <form action={signOut}>
          <button type="submit" className="block w-full px-4 py-2 text-left text-sm hover:bg-stone-100">
            {ja.auth.logout}
          </button>
        </form>
      </div>
    </details>
  );
}
