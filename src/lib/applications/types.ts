import type { CalendarEvent } from '@/lib/events/types';
import type { Priority } from './constants';

/** 列表的一列。日期、時間都是字串（ISO），可以直接傳給 client component。 */
export type ApplicationRow = {
  id: string;
  company: string;
  jobTitle: string;
  industry: string;
  priority: Priority;
  statusOptionId: string;
  stage: number;
  memo: string;
  jobUrl: string;
  appliedOn: string | null;
  location: string;
  salary: string;
  /** null：未設定 */
  sourceOptionId: string | null;
  postingText: string;
  createdAt: string;
  updatedAt: string;
};

export type StatusOption = {
  id: string;
  label: string;
  /** null：沿用前一個進捗的階段 */
  stage: number | null;
  color: string;
  sortOrder: number;
};

/** 應募的來源（応募経路）選項。 */
export type SourceOption = {
  id: string;
  label: string;
  color: string;
  sortOrder: number;
};

export type StatusChange = { fromLabel: string | null; toLabel: string; changedAt: string };

/** 詳細側欄的資料：進捗變更紀錄和這筆應募的行程。 */
export type ApplicationDetail = { history: StatusChange[]; events: CalendarEvent[] };
