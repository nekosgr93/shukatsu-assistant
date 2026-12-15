// 應募表格的 TanStack Table v9 設定（獨立出來，方便用腳本驗證排序）。
import {
  columnResizingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
} from '@tanstack/react-table';

// v9 只會用註冊過的排序函式；沒註冊時全部退回 basic（區分大小寫、"10" 排在 "2" 前）。
export const features = tableFeatures({
  columnVisibilityFeature,
  columnSizingFeature,
  columnResizingFeature,
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, text: sortFn_text, basic: sortFn_basic, datetime: sortFn_datetime },
});

/** 來源：依選項順序排；未設定（null）轉成 undefined，配合 `sortUndefined: 'last'` 排在最後。 */
export const sourceRankAccessor = (order: Map<string, number>) => (r: { sourceOptionId: string | null }) =>
  r.sourceOptionId === null ? undefined : (order.get(r.sourceOptionId) ?? order.size);

/** 応募日：null 轉成 undefined，`sortUndefined: 'last'` 才會把空的排在最後（它只認 undefined）。 */
export const appliedOnAccessor = (r: { appliedOn: string | null }) => r.appliedOn ?? undefined;
