'use client';

import { Select } from '@/components/ui';
import { ja } from '@/messages/ja';

const pad = (n: number) => String(n).padStart(2, '0');
const HOURS = Array.from({ length: 24 }, (_, h) => pad(h));
const MINUTES = Array.from({ length: 12 }, (_, i) => pad(i * 5));

/**
 * 時、分兩個下拉，固定 24 小時制（瀏覽器內建的時間欄位會依語言顯示 AM/PM）。
 * value／onChange 是 'HH:MM'。分是 5 分鐘一格；既有的值不在格子上時，也列進選單，不會被改掉。
 * 給 name 時另外放一個 hidden input，讓一般表單送出。
 */
export function TimeSelect({ value, onChange, name }: { value: string; onChange: (v: string) => void; name?: string }) {
  const [hour = '00', minute = '00'] = value.split(':');
  const minutes = MINUTES.includes(minute) ? MINUTES : [...MINUTES, minute].sort();

  return (
    <span className="flex items-center gap-1">
      <Select aria-label={ja.common.hour} value={hour} onChange={(e) => onChange(`${e.target.value}:${minute}`)} className="w-20">
        {HOURS.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </Select>
      <span aria-hidden>:</span>
      <Select aria-label={ja.common.minute} value={minute} onChange={(e) => onChange(`${hour}:${e.target.value}`)} className="w-20">
        {minutes.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </Select>
      {name && <input type="hidden" name={name} value={value} />}
    </span>
  );
}
