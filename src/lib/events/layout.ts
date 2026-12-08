// 週檢視的排版（純函式）：行程在一天裡的位置，以及重疊時的並排方式。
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

/**
 * 互相重疊的一群行程平分寬度：依開始時間排序，每筆放進第一個空出來的欄。
 * 首尾相接（A 結束 = B 開始）不算重疊。
 */
export function layoutDay<T extends { id: string; startMin: number; endMin: number }>(
  items: T[],
): Map<string, { col: number; cols: number }> {
  const result = new Map<string, { col: number; cols: number }>();
  const sorted = [...items].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  let group: { id: string; col: number }[] = [];
  let colEnds: number[] = [];
  let groupEnd = -1;
  const flush = () => {
    for (const g of group) result.set(g.id, { col: g.col, cols: colEnds.length });
    group = [];
    colEnds = [];
  };

  for (const it of sorted) {
    if (it.startMin >= groupEnd) flush();
    let col = colEnds.findIndex((end) => end <= it.startMin);
    if (col === -1) col = colEnds.push(it.endMin) - 1;
    else colEnds[col] = it.endMin;
    group.push({ id: it.id, col });
    groupEnd = Math.max(groupEnd, it.endMin);
  }
  flush();
  return result;
}
