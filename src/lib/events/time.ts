// 行事曆的日期與時區計算（純函式）。
// LocalDateTime 'YYYY-MM-DDTHH:mm'、LocalDate 'YYYY-MM-DD' 是「某個時區裡的牆上時間」，本身不帶時區；
// UTC 一律用 ISO 字串。只算日曆（加天數、找週一）時用 UTC 的 TZDate 當成沒有時區的日期，
// 不受執行環境時區影響。
import { TZDate } from '@date-fns/tz';
import { addDays, addMinutes, addMonths, format, isValid, parse, startOfMonth, startOfWeek } from 'date-fns';

export type LocalDate = string;
export type LocalDateTime = string;
export type CalendarView = 'month' | 'week';

const DATE_FMT = 'yyyy-MM-dd';
const DATETIME_FMT = "yyyy-MM-dd'T'HH:mm";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** 接受的年份範圍：0〜99 年會被 Date 當成 1900 年代，也不會是真的行程。 */
const MIN_YEAR = 1970;
const MAX_YEAR = 2100;
const yearOk = (local: string) => {
  const y = Number(local.slice(0, 4));
  return y >= MIN_YEAR && y <= MAX_YEAR;
};

/** 沒有時區的日曆日期（內部用 UTC 表示）。 */
function naive(local: LocalDate | LocalDateTime): TZDate {
  const [d, t = '00:00'] = local.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  return new TZDate(y, m - 1, day, h, mi, 'UTC');
}

/** DB 的 timestamptz 字串（'2026-12-09 01:00:00+00'）和 ISO 都接受。 */
function toInstant(iso: string): number {
  const normalized = iso.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00');
  return new Date(normalized).getTime();
}

/** DB 的 timestamptz 字串 → ISO（UTC）。 */
export function toIso(ts: string): string {
  return new Date(toInstant(ts)).toISOString();
}

export function localToUtc(local: LocalDateTime, tz: string): string {
  const n = naive(local);
  const zoned = new TZDate(n.getFullYear(), n.getMonth(), n.getDate(), n.getHours(), n.getMinutes(), tz);
  return new Date(zoned.getTime()).toISOString();
}

export function utcToLocal(iso: string, tz: string): LocalDateTime {
  return format(new TZDate(toInstant(iso), tz), DATETIME_FMT);
}

/**
 * 這個時區裡真的存在的時間：年份在範圍內，且轉成 UTC 再轉回來不變。
 * 擋下 2/30、夏令時間跳過的時段（例如紐約 3/8 的 2:30）這類會被默默改掉的值。
 */
export function isValidLocal(local: LocalDateTime, tz: string): boolean {
  return yearOk(local) && utcToLocal(localToUtc(local, tz), tz) === local;
}

export function addMinutesLocal(local: LocalDateTime, minutes: number): LocalDateTime {
  return format(addMinutes(naive(local), minutes), DATETIME_FMT);
}

export function addDaysLocal(date: LocalDate, days: number): LocalDate {
  return format(addDays(naive(date), days), DATE_FMT);
}

/** 曜日的索引，月曜 = 0、日曜 = 6（對應 ja.calendar.weekdays）。 */
export function weekdayIndex(date: LocalDate): number {
  return (naive(date).getDay() + 6) % 7;
}

/** date 所在的那一週（月曜〜日曜）。 */
export function weekDays(date: LocalDate): LocalDate[] {
  const monday = startOfWeek(naive(date), { weekStartsOn: 1 });
  return Array.from({ length: 7 }, (_, i) => format(addDays(monday, i), DATE_FMT));
}

/** 月檢視的 42 格：從當月 1 日那週的月曜開始。 */
export function monthGrid(date: LocalDate): LocalDate[] {
  const first = startOfWeek(startOfMonth(naive(date)), { weekStartsOn: 1 });
  return Array.from({ length: 42 }, (_, i) => format(addDays(first, i), DATE_FMT));
}

/** 土曜、日曜。 */
export function isWeekend(date: LocalDate): boolean {
  const d = naive(date).getDay();
  return d === 0 || d === 6;
}

/** 畫面範圍的 UTC 區間 [from, to)。 */
export function visibleRange(view: CalendarView, date: LocalDate, tz: string): { from: string; to: string } {
  const days = view === 'week' ? weekDays(date) : monthGrid(date);
  const end = format(addDays(naive(days[days.length - 1]), 1), DATE_FMT);
  return { from: localToUtc(`${days[0]}T00:00`, tz), to: localToUtc(`${end}T00:00`, tz) };
}

export function shiftDate(view: CalendarView, date: LocalDate, dir: -1 | 1): LocalDate {
  const d = naive(date);
  return format(view === 'week' ? addDays(d, 7 * dir) : addMonths(d, dir), DATE_FMT);
}

/** 網址參數：不合法就回到週檢視、今天。 */
export function parseCalendarParams(
  sp: { view?: string; date?: string },
  today: LocalDate,
): { view: CalendarView; date: LocalDate } {
  const view: CalendarView = sp.view === 'month' ? 'month' : 'week';
  const ok =
    typeof sp.date === 'string' &&
    DATE_RE.test(sp.date) &&
    yearOk(sp.date) &&
    isValid(parse(sp.date, DATE_FMT, new Date())) &&
    format(parse(sp.date, DATE_FMT, new Date()), DATE_FMT) === sp.date;
  return { view, date: ok ? sp.date! : today };
}
