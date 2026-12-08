import Link from 'next/link';
import type { ReactNode } from 'react';
import { ScrollArea } from '@/components/app-shell/scroll-area';
import { UserMenu } from '@/components/app-shell/user-menu';
import { getProfile } from '@/lib/workspaces/queries';
import { ja } from '@/messages/ja';

/**
 * 登入後所有頁面共用的外框：頂部橫條（App 名稱＋個人選單）。未登入時 getProfile 會導回 /login。
 * 電腦版（md 以上）外框固定為視窗高度，頂部橫條不動，只有下面的內容區捲動；手機版整頁捲動。
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const profile = await getProfile();

  return (
    <div className="flex min-h-screen flex-col md:h-screen md:overflow-hidden">
      <header className="flex shrink-0 items-center justify-between border-b border-stone-200 bg-white px-6 py-3">
        <Link href="/" className="text-sm font-semibold">
          {ja.appName}
        </Link>
        <UserMenu displayName={profile.displayName} />
      </header>
      <ScrollArea as="div" className="flex min-h-0 flex-1 flex-col md:overflow-y-auto">
        {children}
      </ScrollArea>
    </div>
  );
}
