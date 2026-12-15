/**
 * 建立 workspace 時帶入的預設進捗選項。
 * stage：0 未応募、1 応募済、2 面接、3 最終面接、4 内定；null 代表「沿用前一個進捗的階段」。
 */
export const DEFAULT_STATUS_OPTIONS: readonly {
  label: string;
  stage: number | null;
  color: string;
  sortOrder: number;
}[] = [
  { label: '未応募', stage: 0, color: 'gray', sortOrder: 10 },
  { label: '応募完了', stage: 1, color: 'blue', sortOrder: 20 },
  { label: '書類審査不合格', stage: 1, color: 'red', sortOrder: 30 },
  { label: 'コーディングテスト不合格', stage: 1, color: 'red', sortOrder: 40 },
  { label: '一次面接', stage: 2, color: 'purple', sortOrder: 50 },
  { label: '二次面接', stage: 2, color: 'purple', sortOrder: 60 },
  { label: '面接不合格', stage: 2, color: 'red', sortOrder: 70 },
  { label: '最終面接', stage: 3, color: 'orange', sortOrder: 80 },
  { label: '最終面接不合格', stage: 3, color: 'red', sortOrder: 90 },
  { label: '内定', stage: 4, color: 'green', sortOrder: 100 },
  { label: '内定承諾', stage: 4, color: 'green', sortOrder: 110 },
  { label: '内定辞退', stage: 4, color: 'gray', sortOrder: 120 },
  { label: '選考辞退', stage: null, color: 'gray', sortOrder: 130 },
];

/** 建立 workspace 時帶入的預設來源（応募経路）選項。 */
export const DEFAULT_SOURCE_OPTIONS: readonly { label: string; color: string; sortOrder: number }[] = [
  { label: '自己応募', color: 'green', sortOrder: 10 },
  { label: 'LinkedInヘッドハンター', color: 'blue', sortOrder: 20 },
];
