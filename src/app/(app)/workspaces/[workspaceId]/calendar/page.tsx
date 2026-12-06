import { ja } from '@/messages/ja';

/** 行事曆：之後的計畫實作。 */
export default function CalendarPage() {
  return (
    <div>
      <h1 className="text-xl font-semibold">{ja.nav.calendar}</h1>
      <p className="mt-4 text-sm text-stone-500">{ja.placeholder.comingSoon}</p>
    </div>
  );
}
