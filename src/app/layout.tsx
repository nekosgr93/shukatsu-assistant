import type { Metadata } from 'next';
import { ja } from '@/messages/ja';
import './globals.css';

export const metadata: Metadata = {
  title: ja.appName,
  description: '応募状況・面接予定・企業研究をひとつにまとめる転職管理ツール',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
