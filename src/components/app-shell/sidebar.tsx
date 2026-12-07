'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { ja } from '@/messages/ja';

/** 左側導覽：workspace 切換＋首頁、應募列表、行事曆、進捗選項、workspace 設定。 */
export function Sidebar({ workspaceId, switcher }: { workspaceId: string; switcher: ReactNode }) {
  const pathname = usePathname();
  const base = `/workspaces/${workspaceId}`;
  const links = [
    { href: base, label: ja.nav.home },
    { href: `${base}/applications`, label: ja.nav.applications },
    { href: `${base}/calendar`, label: ja.nav.calendar },
    { href: `${base}/status-options`, label: ja.nav.statusOptions },
    { href: `${base}/settings`, label: ja.nav.workspaceSettings },
  ];

  return (
    <aside className="w-full shrink-0 border-b border-stone-200 bg-stone-100/60 p-4 md:w-60 md:border-r md:border-b-0">
      {switcher}
      <nav className="mt-4 flex gap-1 md:flex-col">
        {links.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            aria-current={pathname === l.href ? 'page' : undefined}
            className="rounded-md px-3 py-2 text-sm text-stone-700 hover:bg-stone-200 aria-[current=page]:bg-white aria-[current=page]:font-medium aria-[current=page]:shadow-sm"
          >
            {l.label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}
