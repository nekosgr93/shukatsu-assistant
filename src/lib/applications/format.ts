// 日期顯示（client、server 都能用）。格式依 phase_1.md：2026/09/12。

/** Postgres 的 timestamptz 文字（"2026-12-06 07:58:59.768+00"）或 ISO 字串轉成 Date。 */
export function parseTimestamp(value: string): Date {
  const iso = value.includes('T') ? value : value.replace(' ', 'T');
  // "+00" → "+00:00"（部分瀏覽器不接受只有小時的時差）
  return new Date(iso.replace(/([+-]\d{2})$/, '$1:00'));
}

const dateFormatters = new Map<string, Intl.DateTimeFormat>();
function dateFormatter(timeZone: string) {
  let f = dateFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    dateFormatters.set(timeZone, f);
  }
  return f;
}

/** 時間戳記 → 使用者時區的 YYYY-MM-DD（篩選比較用）。 */
export function toLocalDate(value: string, timeZone: string): string {
  return dateFormatter(timeZone).format(parseTimestamp(value));
}

/** 時間戳記 → 使用者時區的 2026/09/12。 */
export function formatDate(value: string, timeZone: string): string {
  return toLocalDate(value, timeZone).replaceAll('-', '/');
}

/** 日期欄位（YYYY-MM-DD）→ 2026/09/12。 */
export function formatDay(value: string | null): string {
  return value ? value.replaceAll('-', '/') : '';
}

/** 時間戳記 → 使用者時區的 2026/09/12 14:03。 */
export function formatDateTime(value: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(parseTimestamp(value));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}/${get('month')}/${get('day')} ${get('hour')}:${get('minute')}`;
}
