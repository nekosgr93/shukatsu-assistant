'use client';

import { STATUS_COLORS } from '@/components/badge';
import { Select } from '@/components/ui';
import { ja } from '@/messages/ja';

const t = ja.statusOptions;

/** 選項顏色的下拉選單（進捗選項、來源選項共用）。 */
export function ColorSelect({ value, onChange, disabled }: { value: string; onChange: (c: string) => void; disabled?: boolean }) {
  return (
    <Select aria-label={t.color} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} className="w-28">
      {STATUS_COLORS.map((c) => (
        <option key={c} value={c}>
          {t.colors[c]}
        </option>
      ))}
    </Select>
  );
}
