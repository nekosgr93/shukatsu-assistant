/** 到達階段：統計用的包含關係（応募済 ⊃ 面接 ⊃ 最終面接 ⊃ 内定）。phase_1.md 第 3、4 節。 */
export const STAGES = [
  { value: 0, label: '未応募' },
  { value: 1, label: '応募済' },
  { value: 2, label: '面接' },
  { value: 3, label: '最終面接' },
  { value: 4, label: '内定' },
] as const;

export const PRIORITIES = [
  { value: 'high', label: '高', color: 'red' },
  { value: 'normal', label: '普通', color: 'blue' },
  { value: 'low', label: '低', color: 'gray' },
] as const;

export type Priority = (typeof PRIORITIES)[number]['value'];
export const PRIORITY_VALUES = PRIORITIES.map((p) => p.value) as [Priority, ...Priority[]];

/** 列表的欄位，順序就是畫面上的欄位順序。 */
export const COLUMN_IDS = [
  'company',
  'jobTitle',
  'industry',
  'priority',
  'status',
  'updatedAt',
  'memo',
  'jobUrl',
  'appliedOn',
  'location',
  'salary',
  'source',
] as const;

export type ColumnId = (typeof COLUMN_IDS)[number];

export const DEFAULT_HIDDEN_COLUMNS: ColumnId[] = ['jobUrl', 'appliedOn', 'location', 'salary'];

/** 文字欄位的長度上限（DB 的 check 與這裡一致）。 */
export const TEXT_LIMITS = {
  company: 200,
  jobTitle: 200,
  industry: 100,
  location: 200,
  salary: 100,
  jobUrl: 2000,
  memo: 5000,
} as const;

/** 篩選和選單裡代表「來源未設定」的值（不會和 uuid 撞到）。 */
export const NO_SOURCE = 'none';

/** 批次操作一次最多處理的筆數。 */
export const MAX_BATCH = 500;
