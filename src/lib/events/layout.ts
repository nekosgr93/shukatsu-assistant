// 週檢視的排版（純函式）：行程在一天裡的位置。同一個 workspace 的行程不會重疊，所以不需要並排。
import type { LocalDate, LocalDateTime } from './time';

const DAY_MIN = 24 * 60;

const minutesOf = (local: LocalDateTime) => {
  const [h, m] = local.slice(11, 16).split(':').map(Number);
  return h * 60 + m;
};

/** 行程畫在開始那天；結束在別天時截在 24:00。 */
export function placeInDay(startLocal: LocalDateTime, endLocal: LocalDateTime): { day: LocalDate; startMin: number; endMin: number } {
  const day = startLocal.slice(0, 10);
  const startMin = minutesOf(startLocal);
  const endMin = endLocal.slice(0, 10) === day ? minutesOf(endLocal) : DAY_MIN;
  return { day, startMin, endMin };
}
