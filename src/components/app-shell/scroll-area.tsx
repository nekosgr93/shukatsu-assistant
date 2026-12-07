'use client';

import { usePathname } from 'next/navigation';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

/**
 * 電腦版自己捲動的內容區。換頁（pathname 改變）時捲回最上面：
 * 捲動的不是視窗，Next.js 換頁時的捲動處理在這裡不可靠（捲得少時不動、捲得多時切掉上方留白）。
 * 只改 query（例如 ?app= 開詳細側欄）時維持原位置。
 */
export function ScrollArea({ as: Tag, className, children }: { as: 'main' | 'div'; className: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const pathname = usePathname();

  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = 0;
  }, [pathname]);

  return (
    <Tag ref={ref as never} className={className}>
      {children}
    </Tag>
  );
}
