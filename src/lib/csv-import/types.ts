import type { Priority } from '@/lib/applications/constants';
import type { ApplicationRow, StatusOption } from '@/lib/applications/types';

// rows[i].length === headers.length
export type CsvTable = { headers: string[]; rows: string[][] };

export type ImportTarget =
  | 'company' | 'job' | 'jobUrl' | 'industry' | 'priority' | 'status' | 'memo'
  | 'updatedOn' | 'appliedOn' | 'location' | 'salary' | 'source' | 'appendMemo' | 'skip';

// index 對應 CSV 的欄號
export type ColumnMapping = ImportTarget[];

// value 是 cleanCell 之後的值，空白是 ''
export type ValueCount = { value: string; count: number };

export type Stage = 0 | 1 | 2 | 3 | 4;

export type NewOptionDraft = { key: string; label: string; stage: Stage; color: string };

// existing 的 stage 只在選項的 stage 為 null（沿用前一個）時使用
export type StatusChoice = { kind: 'existing'; optionId: string; stage: Stage } | { kind: 'new'; key: string };
// null = 尚未選
export type StatusMap = Record<string, StatusChoice | null>;
export type PriorityMap = Record<string, Priority | null>;

export type ImportRow = {
  company: string;
  jobTitle: string;
  jobUrl: string;
  industry: string;
  priority: Priority;
  status: { optionId: string } | { newKey: string };
  stage: Stage;
  memo: string;
  location: string;
  salary: string;
  /** 來源的名稱（trim 後）；空字串 = 未設定。依名稱對應到選項，找不到就新增 */
  source: string;
  updatedOn: string | null;
  appliedOn: string | null;
};

export type ImportPayload = { newOptions: NewOptionDraft[]; rows: ImportRow[] };

export type BuildInput = {
  table: CsvTable;
  columns: ColumnMapping;
  statusMap: StatusMap;
  priorityMap: PriorityMap;
  newOptions: NewOptionDraft[];
  options: StatusOption[];
  existing: ApplicationRow[];
  includeDuplicates: boolean;
};

// line = 資料列 index + 2（標題是第 1 行）
export type RowIssue = { line: number; message: string };
