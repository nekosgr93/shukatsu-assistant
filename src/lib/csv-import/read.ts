import Papa from 'papaparse';
import { ja } from '@/messages/ja';
import { MAX_IMPORT_ROWS } from './constants';
import type { CsvTable } from './types';

// 先試 UTF-8（嚴格），失敗改用 Shift_JIS；去掉開頭 BOM
export function decodeCsv(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('shift_jis').decode(bytes);
  }
  return text.replace(/^\uFEFF/, '');
}

// 空白標題改成「列 N」，重複的在後面加 (2)、(3)
function normalizeHeaders(raw: string[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((h, i) => {
    const name = h.trim() === '' ? `列 ${i + 1}` : h;
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return count === 1 ? name : `${name} (${count})`;
  });
}

export function readCsv(text: string): { ok: true; table: CsvTable } | { ok: false; error: string } {
  const parsed = Papa.parse<string[]>(text, { skipEmptyLines: 'greedy' });
  // 引號未閉合會把後面整份檔案吞進同一格；papaparse 的 row 是含標題列的 0 起算，+1 即試算表列號
  const quoteError = parsed.errors.find((e) => e.type === 'Quotes');
  if (quoteError) return { ok: false, error: ja.csvImport.badQuotes((quoteError.row ?? 0) + 1) };
  const [rawHeaders, ...dataRows] = parsed.data;
  if (!rawHeaders || dataRows.length === 0) return { ok: false, error: ja.csvImport.noRows };
  if (dataRows.length > MAX_IMPORT_ROWS) return { ok: false, error: ja.csvImport.tooManyRows(dataRows.length) };

  const headers = normalizeHeaders(rawHeaders);
  const rows = dataRows.map((r) => headers.map((_, i) => r[i] ?? ''));
  return { ok: true, table: { headers, rows } };
}
