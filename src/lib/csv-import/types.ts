// rows[i].length === headers.length
export type CsvTable = { headers: string[]; rows: string[][] };

export type ImportTarget =
  | 'company' | 'job' | 'jobUrl' | 'industry' | 'priority' | 'status' | 'memo'
  | 'updatedOn' | 'appliedOn' | 'location' | 'salary' | 'channel' | 'appendMemo' | 'skip';

// index 對應 CSV 的欄號
export type ColumnMapping = ImportTarget[];
