'use client';

import type { Stats } from '@/lib/applications/view';
import { ja } from '@/messages/ja';

const t = ja.applications;

const CARDS = [
  { key: 'total', stage: 1 },
  { key: 'interview', stage: 2 },
  { key: 'final', stage: 3 },
  { key: 'offer', stage: 4 },
] as const;

/** 4 張統計卡片。數字永遠是整個 workspace；點卡片把列表篩選成該段階以上（再點一次取消）。 */
export function StatsCards({
  stats,
  minStage,
  onSelect,
}: {
  stats: Stats;
  minStage: number | undefined;
  onSelect: (stage: 1 | 2 | 3 | 4 | undefined) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {CARDS.map(({ key, stage }) => {
        const n = stats[key];
        const active = minStage === stage;
        const pct = key === 'total' ? null : stats.total === 0 ? '—' : `${Math.round((n / stats.total) * 100)}%`;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(active ? undefined : stage)}
            className={`rounded-lg border bg-white p-4 text-left transition hover:border-stone-400 ${
              active ? 'border-stone-800 ring-1 ring-stone-800' : 'border-stone-200'
            }`}
          >
            <div className="text-xs text-stone-500">{t.stats[key]}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{n}</div>
            <div className="mt-0.5 h-4 text-xs text-stone-500 tabular-nums">{pct}</div>
          </button>
        );
      })}
    </div>
  );
}
