import { ja } from '@/messages/ja';

/** workspace 首頁：提醒（未來 7 天的面試）。下一份計畫實作。 */
export default function WorkspaceHomePage() {
  return (
    <div>
      <h1 className="text-xl font-semibold">{ja.nav.home}</h1>
      <p className="mt-4 text-sm text-stone-500">{ja.placeholder.comingSoon}</p>
    </div>
  );
}
