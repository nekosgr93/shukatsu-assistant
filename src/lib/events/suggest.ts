import type { StatusOption } from '@/lib/applications/types';
import { ja } from '@/messages/ja';
import type { EventKind } from './constants';

/** 會詢問進捗的種類，以及找不到同名選項時用的到達階段。 */
const KIND_STAGE: Partial<Record<EventKind, number>> = { first: 2, second: 2, final: 3 };

/**
 * 連結應募的面試儲存後，建議要改成的進捗（phase_1.md 第 5 節「與進捗連動」）。
 * 1. 先找名稱和種類一樣的選項；找不到就找同到達階段、排序最前面的選項。
 * 2. 那個選項排在目前進捗後面才建議，否則回傳 null。
 */
export function suggestStatus(kind: EventKind, currentOptionId: string, options: StatusOption[]): StatusOption | null {
  const stage = KIND_STAGE[kind];
  if (stage === undefined) return null;
  const current = options.find((o) => o.id === currentOptionId);
  if (!current) return null;

  const sorted = [...options].sort((a, b) => a.sortOrder - b.sortOrder);
  const target = sorted.find((o) => o.label === ja.events.kinds[kind]) ?? sorted.find((o) => o.stage === stage);
  if (!target || target.sortOrder <= current.sortOrder) return null;
  return target;
}
