import type { ReactNode } from 'react';
import { ja } from '@/messages/ja';

/** 登入、註冊、密碼重設、錯誤頁共用的置中外框。 */
export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm space-y-6">
        <p className="text-center text-sm font-semibold tracking-wide text-stone-500">{ja.appName}</p>
        <div className="rounded-lg border border-stone-200 bg-white p-6 shadow-sm">
          <h1 className="mb-5 text-lg font-semibold">{title}</h1>
          {children}
        </div>
      </div>
    </main>
  );
}
