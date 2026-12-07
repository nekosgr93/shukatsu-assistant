import { describe, expect, it } from 'vitest';
import { ja } from '@/messages/ja';
import { decodeCsv, readCsv } from './read';

describe('csv read', () => {
  it('decodes UTF-8 with BOM and Shift_JIS', () => {
    const utf8 = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('会社,進捗\nA社,まだ')]);
    expect(decodeCsv(utf8)).toBe('会社,進捗\nA社,まだ');
    // 「会社」の Shift_JIS：89EF 8ED0
    expect(decodeCsv(new Uint8Array([0x89, 0xef, 0x8e, 0xd0]))).toBe('会社');
  });
  it('accepts 300 data rows, rejects 301, ignores blank rows', () => {
    const body = (n: number) => ['会社', ...Array.from({ length: n }, (_, i) => `C${i}`)].join('\n');
    expect(readCsv(body(300) + '\n\n,\n')).toMatchObject({ ok: true });
    expect(readCsv(body(301))).toEqual({ ok: false, error: ja.csvImport.tooManyRows(301) });
  });
  it('keeps quoted commas and newlines in a cell', () => {
    const r = readCsv('会社,職種\n"A, Inc.","Software Development Engineer –\nSI"');
    expect(r.ok && r.table.rows[0]).toEqual(['A, Inc.', 'Software Development Engineer –\nSI']);
  });
  it('names blank and duplicate headers', () => {
    const r = readCsv('会社,,メモ,メモ\na,b,c,d');
    expect(r.ok && r.table.headers).toEqual(['会社', '列 2', 'メモ', 'メモ (2)']);
  });
  it('pads short rows and errors on header-only or empty input', () => {
    const r = readCsv('会社,メモ\na');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.table.rows[0]).toEqual(['a', '']);
    expect(readCsv('会社,メモ\n')).toEqual({ ok: false, error: ja.csvImport.noRows });
    expect(readCsv('')).toEqual({ ok: false, error: ja.csvImport.noRows });
  });
  it('rejects an unterminated quote and names the row', () => {
    const r = readCsv('会社,メモ,進捗\nA社,"メモ開始,まだ\nB社,x,まだ\nC社,y,まだ');
    expect(r).toEqual({ ok: false, error: ja.csvImport.badQuotes(2) });
  });
});
