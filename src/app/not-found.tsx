import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';
import { ja } from '@/messages/ja';

/**
 * 404：不存在的網址，以及 notFound()（例如別人的或不存在的 workspace）。
 * 兩種情況顯示同一個訊息，不透露資料是否存在。
 */
export default function NotFound() {
  return (
    <AuthShell title={ja.notFound.title}>
      <p className="text-sm text-stone-700">{ja.notFound.description}</p>
      <p className="mt-6 text-sm">
        <Link href="/" className="font-medium underline">
          {ja.notFound.backHome}
        </Link>
      </p>
    </AuthShell>
  );
}
