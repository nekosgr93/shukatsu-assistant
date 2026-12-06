import { ja } from '@/messages/ja';

/** 應募列表：下一份計畫實作。 */
export default function ApplicationsPage() {
  return (
    <div>
      <h1 className="text-xl font-semibold">{ja.nav.applications}</h1>
      <p className="mt-4 text-sm text-stone-500">{ja.placeholder.comingSoon}</p>
    </div>
  );
}
