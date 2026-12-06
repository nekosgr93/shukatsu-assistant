'use client';

import { Button, Select } from '@/components/ui';
import { PRIORITIES, type Priority } from '@/lib/applications/constants';
import type { StatusOption } from '@/lib/applications/types';
import { ja } from '@/messages/ja';

const t = ja.applications.batch;

/** 有勾選時出現在表格上方的批次操作列。 */
export function BatchBar({
  count,
  options,
  busy,
  onStatus,
  onPriority,
  onDelete,
  onClear,
}: {
  count: number;
  options: StatusOption[];
  busy: boolean;
  onStatus: (optionId: string) => void;
  onPriority: (p: Priority) => void;
  onDelete: () => void;
  onClear: () => void;
}) {
  return (
    <div
      role="toolbar"
      aria-label={t.toolbar}
      className="flex flex-wrap items-center gap-2 rounded-md border border-stone-300 bg-stone-100 px-3 py-2 text-sm"
    >
      <span className="font-medium tabular-nums">{t.selected(count)}</span>
      <Select
        aria-label={t.changeStatus}
        value=""
        disabled={busy}
        onChange={(e) => e.target.value && onStatus(e.target.value)}
        className="w-44 py-1"
      >
        <option value="">{t.changeStatus}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </Select>
      <Select
        aria-label={t.changePriority}
        value=""
        disabled={busy}
        onChange={(e) => e.target.value && onPriority(e.target.value as Priority)}
        className="w-36 py-1"
      >
        <option value="">{t.changePriority}</option>
        {PRIORITIES.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </Select>
      <Button
        type="button"
        variant="secondary"
        className="px-3 py-1 text-red-700"
        disabled={busy}
        onClick={() => window.confirm(t.confirmDelete(count)) && onDelete()}
      >
        {ja.common.delete}
      </Button>
      <button type="button" className="ml-auto text-stone-600 hover:text-stone-900" onClick={onClear}>
        {t.clear}
      </button>
    </div>
  );
}
