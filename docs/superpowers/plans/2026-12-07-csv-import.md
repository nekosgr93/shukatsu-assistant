# CSV 匯入 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在應募列表的工具列加上「CSV インポート」對話框，把 Notion／Excel／Google Sheets 匯出的 CSV 匯入目前的 workspace。

**Architecture:** 解析、對應、正規化、重複判斷都是 `src/lib/csv-import/` 底下的純函式（瀏覽器端執行，單元測試）。瀏覽器把整理好的 payload 送給 server action `importApplications`，它用 zod 重新檢查，在一筆交易裡寫入新選項、應募和變更紀錄。對話框是 `applications/` 底下的 client component，由工具列的按鈕開啟。

**Tech Stack:** Next.js 16.5 App Router、Drizzle 0.45＋postgres.js（`withUser`）、zod 4、papaparse 5.7、Vitest 5。

**Spec:** `docs/superpowers/specs/2026-12-07-csv-import-design.md`

## Global Constraints

- 一次最多 300 列（空白列不算）；超過時訊息：「データが多すぎます（N 行）。300 行以下に分けてインポートしてください。」
- 不改 `next.config.ts`；payload 估算超過 900,000 bytes（JSON、UTF-8）時拒絕並提示拆檔。
- 檔案上限 5 MB。
- UI 文字是日文，放在 `src/messages/ja.ts` 的新區塊 `csvImport`；程式註解用中文。
- 文字長度上限沿用 `TEXT_LIMITS`（`src/lib/applications/constants.ts`）；超過是錯誤列，不截斷。
- 資料存取只用 `withUser`；寫入前 `ensureWritable`。
- 匯入只新增，不更新既有應募；不寫 `applied_on`，除非有欄位對到応募日。
- LF 換行。

## Review Focus

1. Excel 存的 Shift_JIS CSV（日文標題）→ 解碼正確、標題自動對上。（Task 1 測試）
2. 進捗欄有空白格 → 出現「（空白）」這個值，預設對到第一個選項，不會讓整列變錯誤。（Task 3 測試）
3. 同一個檔案匯入兩次 → 第二次全部被判為重複、預設略過。（Task 3 測試）
4. 只有標題列或完全空白的檔案 → 明確的錯誤訊息，不會當掉。（Task 1 測試）
5. 新增選項的名稱和現有選項相同（前後空白不同也算）→ 對應那一步擋下；繞過時 server 回傳 `duplicateLabel`，什麼都不寫入。（Task 3、Task 4 測試）

---

## File Structure

| 檔案 | 責任 |
| --- | --- |
| `src/lib/csv-import/constants.ts` | `MAX_IMPORT_ROWS = 300`、`MAX_IMPORT_BYTES = 900_000`、`MAX_FILE_BYTES = 5 * 1024 * 1024`、`PREVIEW_ROWS = 20` |
| `src/lib/csv-import/types.ts` | 所有共用型別（見 Task 1–3 的 Interfaces） |
| `src/lib/csv-import/read.ts` | 解碼與 CSV 解析、列數上限 |
| `src/lib/csv-import/columns.ts` | 欄位目標、標題自動對應 |
| `src/lib/csv-import/cells.ts` | 每一格的正規化、日期、職種逐格判斷 |
| `src/lib/csv-import/values.ts` | 進捗／順位的不同值、自動對應 |
| `src/lib/csv-import/build.ts` | 從對應結果產生 payload、預覽、錯誤列、重複、大小 |
| `src/lib/csv-import/payload-schema.ts` | server 用的 zod schema（不放在 `'use server'` 檔） |
| `src/lib/csv-import/actions.ts` | `'use server'`：`importApplications` |
| `src/lib/csv-import/__fixtures__/sample.csv` | 合成 fixture（假公司名，特徵同 spec 開頭） |
| `src/app/(app)/workspaces/[workspaceId]/applications/import-dialog.tsx` | 三步對話框 |
| `toolbar.tsx`、`applications-view.tsx` | 按鈕與接線 |
| `tests/db/csv-import.test.ts` | action 的 db 測試 |

---

### Task 1: 讀檔（解碼、解析、上限）

**Files:**
- Create: `src/lib/csv-import/constants.ts`, `types.ts`, `read.ts`, `read.test.ts`
- Modify: `package.json`（`pnpm add papaparse@5.7.1` 與 `pnpm add -D @types/papaparse@5.5.2`）、`src/messages/ja.ts`（新增 `csvImport` 區塊）

**Interfaces:**
- Produces:
  - `decodeCsv(bytes: Uint8Array): string` — 先 `new TextDecoder('utf-8', { fatal: true })`，失敗改用 `'shift_jis'`；去掉開頭 BOM。
  - `type CsvTable = { headers: string[]; rows: string[][] }` — `rows[i].length === headers.length`（不足補 `''`，多的捨棄）。
  - `readCsv(text: string): { ok: true; table: CsvTable } | { ok: false; error: string }` — papaparse（`skipEmptyLines: 'greedy'`）；第一列是標題；空白標題改成 `列 N`（N 從 1 起算的欄號），重複標題在後面的加 ` (2)`、` (3)`。
  - `ja.csvImport` 至少有：`tooManyRows(n: number)` →「データが多すぎます（${n} 行）。300 行以下に分けてインポートしてください。」、`noRows`、`fileTooLarge`、`unreadable`。

- [x] **Step 1: 寫測試 `read.test.ts`**

```ts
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
  expect(readCsv('会社,メモ\na').ok && (readCsv('会社,メモ\na') as any).table.rows[0]).toEqual(['a', '']);
  expect(readCsv('会社,メモ\n')).toEqual({ ok: false, error: ja.csvImport.noRows });
  expect(readCsv('')).toEqual({ ok: false, error: ja.csvImport.noRows });
});
```

- [x] **Step 2: 執行確認失敗**：`pnpm exec vitest run --project unit src/lib/csv-import` → FAIL（模組不存在）。
- [x] **Step 3: 安裝套件、實作 `constants.ts`、`read.ts`、`ja.csvImport`。**
- [x] **Step 4: 執行確認通過**：同上指令 → PASS。
- [x] **Step 5: Commit** `feat(csv-import): decode and parse CSV with a 300-row limit`

實作差異：常數一開始用了別的名稱與 1 MiB 的檔案上限（brief 沒帶到 File Structure 表），已改回本計畫的值。最終審查後追加：papaparse 回報引號錯誤（未閉合的引號）時，`readCsv` 回傳 `ja.csvImport.badQuotes(row)`，不再把後面的列吞進同一格。

---

### Task 2: 欄位對應與每一格的正規化

**Files:**
- Create: `src/lib/csv-import/columns.ts`, `columns.test.ts`, `cells.ts`, `cells.test.ts`

**Interfaces:**
- Consumes: `CsvTable`（Task 1）
- Produces:
  - `type ImportTarget = 'company' | 'job' | 'jobUrl' | 'industry' | 'priority' | 'status' | 'memo' | 'updatedOn' | 'appliedOn' | 'location' | 'salary' | 'channel' | 'appendMemo' | 'skip'`（放在 `types.ts`）
  - `type ColumnMapping = ImportTarget[]` — index 對應 CSV 欄號。
  - `autoMapColumns(headers: string[]): ColumnMapping` — 標題正規化（NFKC、小寫、去掉空白與 `_`）後查 spec「欄位目標」表的字典；每個目標只給第一個符合的欄位，其餘 `'skip'`。
  - `mappingProblems(m: ColumnMapping): string[]` — 回傳錯誤訊息：缺会社、缺進捗、同一目標被選兩次（`appendMemo`、`skip` 除外）。空陣列代表可以下一步。
  - `cleanCell(v: string, multiline: boolean): string` — 把 U+00A0 換成空白再 trim；`multiline` 為 false 時把 `\r\n`/`\n`/`\r` 換成一個空白。
  - `parseImportDate(v: string): { ok: true; value: string | null } | { ok: false }` — 回傳 `YYYY-MM-DD`；接受 `2026/09/12`、`2026-09-12`、`2026/9/1`、`September 12, 2026`、`Sep 12, 2026`、後面接時間（`3:00 PM`、`15:00`）；空字串 → `{ ok: true, value: null }`；不存在的日期（`2026/02/30`）→ `{ ok: false }`。
  - `splitJobCell(v: string): { jobTitle: string; jobUrl: string }` — `new URL()` 可解析且 protocol 為 http/https → `{ jobTitle: '', jobUrl: v }`，否則 `{ jobTitle: v, jobUrl: '' }`。

- [x] **Step 1: 寫測試**

`columns.test.ts`：
```ts
it('maps the real Notion headers', () => {
  expect(autoMapColumns(['会社', 'メモ', '更新日', '業界', '職種', '進捗', '順位']))
    .toEqual(['company', 'memo', 'updatedOn', 'industry', 'job', 'status', 'priority']);
});
it('maps English and full-width headers, case-insensitively', () => {
  expect(autoMapColumns(['Company', 'STATUS', 'Last edited time', 'ＵＲＬ', 'Something']))
    .toEqual(['company', 'status', 'updatedOn', 'jobUrl', 'skip']);
});
it('gives a target to the first matching column only', () => {
  expect(autoMapColumns(['会社', 'Company'])).toEqual(['company', 'skip']);
});
it('reports missing required targets and duplicates', () => {
  expect(mappingProblems(['company', 'status'])).toEqual([]);
  expect(mappingProblems(['memo', 'appendMemo', 'appendMemo'])).toHaveLength(2); // 缺会社、缺進捗
  expect(mappingProblems(['company', 'status', 'memo', 'memo'])).toHaveLength(1);
});
```

`cells.test.ts`：
```ts
it('trims non-breaking spaces and flattens single-line cells', () => {
  expect(cleanCell(' https://up.kinto-jp.com/ ', false)).toBe('https://up.kinto-jp.com/');
  expect(cleanCell('Software Development Engineer –\nSystem Integration', false)).toBe('Software Development Engineer – System Integration');
  expect(cleanCell('a\nb', true)).toBe('a\nb');
});
it('parses supported dates', () => {
  expect(parseImportDate('2026/09/12')).toEqual({ ok: true, value: '2026-09-12' });
  expect(parseImportDate('2026-9-1')).toEqual({ ok: true, value: '2026-09-01' });
  expect(parseImportDate('September 12, 2026 3:00 PM')).toEqual({ ok: true, value: '2026-09-12' });
  expect(parseImportDate('Sep 2, 2026')).toEqual({ ok: true, value: '2026-09-02' });
  expect(parseImportDate('')).toEqual({ ok: true, value: null });
  expect(parseImportDate('2026/02/30')).toEqual({ ok: false });
  expect(parseImportDate('来週')).toEqual({ ok: false });
});
it('splits the job cell by URL', () => {
  expect(splitJobCell('https://herp.careers/v1/x/1')).toEqual({ jobTitle: '', jobUrl: 'https://herp.careers/v1/x/1' });
  expect(splitJobCell('Front-end Engineer')).toEqual({ jobTitle: 'Front-end Engineer', jobUrl: '' });
  expect(splitJobCell('javascript:alert(1)')).toEqual({ jobTitle: 'javascript:alert(1)', jobUrl: '' });
});
```

- [x] **Step 2: 執行確認失敗**：`pnpm exec vitest run --project unit src/lib/csv-import` → 新的兩個檔 FAIL。
- [x] **Step 3: 實作 `columns.ts`、`cells.ts`。**
- [x] **Step 4: 執行確認通過** → PASS。
- [x] **Step 5: Commit** `feat(csv-import): column auto-mapping and cell normalization`

---

### Task 3: 值的對應與產生 payload

**Files:**
- Create: `src/lib/csv-import/values.ts`, `values.test.ts`, `build.ts`, `build.test.ts`, `__fixtures__/sample.csv`
- Modify: `src/lib/csv-import/types.ts`

**Interfaces:**
- Consumes: Task 1、2 的全部；`StatusOption`、`ApplicationRow`（`src/lib/applications/types.ts`）、`Priority`、`TEXT_LIMITS`、`STATUS_COLORS`。
- Produces（型別都在 `types.ts`）:
  - `type ValueCount = { value: string; count: number }` — `value` 是 `cleanCell` 之後的值，空白是 `''`。
  - `distinctValues(table: CsvTable, column: number): ValueCount[]` — 依第一次出現的順序。
  - `type NewOptionDraft = { key: string; label: string; stage: 0 | 1 | 2 | 3 | 4; color: string }`
  - `type StatusChoice = { kind: 'existing'; optionId: string; stage: 0 | 1 | 2 | 3 | 4 } | { kind: 'new'; key: string }` — `existing` 的 `stage` 只在選項的 stage 為 null（沿用前一個）時使用，UI 預設 1。
  - `type StatusMap = Record<string, StatusChoice | null>`、`type PriorityMap = Record<string, Priority | null>`（null = 尚未選）
  - `autoMapStatus(values: ValueCount[], options: StatusOption[]): StatusMap` — 與選項 label 完全相同（兩邊都 trim）→ existing（stage 為該選項 stage ?? 1）；`''` → `sortOrder` 最小的選項；其他 null。
  - `autoMapPriority(values: ValueCount[]): PriorityMap` — 高/high → high；中/普通/normal/medium → normal；低/low → low（不分大小寫）；`''` → normal；其他 null。
  - `newOptionProblems(drafts: NewOptionDraft[], options: StatusOption[]): string[]` — label 空白、超過 50 字、與現有或彼此重複（trim 後比較）。
  - `type ImportRow = { company: string; jobTitle: string; jobUrl: string; industry: string; priority: Priority; status: { optionId: string } | { newKey: string }; stage: 0 | 1 | 2 | 3 | 4; memo: string; location: string; salary: string; channel: string; updatedOn: string | null; appliedOn: string | null }`
  - `type ImportPayload = { newOptions: NewOptionDraft[]; rows: ImportRow[] }`
  - `type BuildInput = { table: CsvTable; columns: ColumnMapping; statusMap: StatusMap; priorityMap: PriorityMap; newOptions: NewOptionDraft[]; options: StatusOption[]; existing: ApplicationRow[]; includeDuplicates: boolean }`
  - `type RowIssue = { line: number; message: string }` — `line` = 資料列 index + 2（標題是第 1 行）。
  - `buildImport(input: BuildInput): { payload: ImportPayload; preview: ImportRow[]; added: number; duplicates: number; errors: RowIssue[] }`
  - `isDuplicate(row: ImportRow, existing: ApplicationRow[]): boolean` — 会社（NFKC、小寫、trim）、jobTitle、jobUrl 三者都相同。
  - `payloadTooLarge(p: ImportPayload): boolean` — `new TextEncoder().encode(JSON.stringify(p)).length > MAX_IMPORT_BYTES`。

`buildImport` 的規則（spec「規則」一節）：
- 每格先 `cleanCell`（`memo` 目標 multiline=true，其他 false）。
- `job` 目標用 `splitJobCell`；同一列另有 `jobUrl` 目標且非空時，`jobUrl` 以那一欄為準。
- `appendMemo` 的欄位：非空的值以 `${header}: ${value}` 逐行接在 memo 後面（memo 非空時先換行）。
- stage：existing 選項的 stage 非 null 用它，null 用 `StatusChoice.stage`；new 用 draft 的 stage。
- 錯誤列（不放進 payload）：会社空白、任何欄位超過 `TEXT_LIMITS`、日期無法解析。一列只報第一個錯誤。
- 進捗或順位的值在 map 裡是 null 時丟出錯誤（UI 保證不會發生）。
- 重複列：`includeDuplicates` 為 false 時不放進 payload，計入 `duplicates`。
- `preview` = payload.rows 的前 `PREVIEW_ROWS` 筆。

- [x] **Step 1: 建立 fixture `sample.csv`**：UTF-8＋BOM，標題 `会社,メモ,更新日,業界,職種,進捗,順位`，12 列，含：3 列職種是網址、1 列職種是含換行的名稱（加引號）、1 列職種空白、進捗用到 `書類審査不合格`、`応募完了`、`一次面落ち`、`まだ`、`書類審査OK`、`コーディングテスト不合格`、1 列進捗空白、1 列会社空白、1 列業界是 `https://example.com/` 加不換行空白、1 列更新日空白、其餘 `2026/09/12` 格式。公司名一律用假名（例：`株式会社サンプルA`）。

- [x] **Step 2: 寫測試**

`values.test.ts`：
```ts
it('lists distinct values with counts, blank included', () => {
  expect(distinctValues({ headers: ['進捗'], rows: [['まだ'], [' まだ '], ['']] }, 0))
    .toEqual([{ value: 'まだ', count: 2 }, { value: '', count: 1 }]);
});
it('auto-maps status by exact label and blank to the first option', () => {
  const m = autoMapStatus([{ value: '書類審査不合格', count: 1 }, { value: '', count: 1 }, { value: '応募完了', count: 1 }], options);
  expect(m['書類審査不合格']).toEqual({ kind: 'existing', optionId: id('書類審査不合格'), stage: 1 });
  expect(m['']).toMatchObject({ kind: 'existing', optionId: id('未応募') });
  expect(m['応募完了']).toBeNull();
});
it('auto-maps priority words and blank', () => {
  expect(autoMapPriority(['High', '普通', '', 'そこそこ'].map((value) => ({ value, count: 1 }))))
    .toEqual({ High: 'high', 普通: 'normal', '': 'normal', そこそこ: null });
});
it('rejects new option labels that clash after trimming', () => {
  expect(newOptionProblems([{ key: 'n1', label: ' 内定 ', stage: 4, color: 'gray' }], options)).toHaveLength(1);
  expect(newOptionProblems([{ key: 'n1', label: 'テスト落ち', stage: 1, color: 'gray' }], options)).toEqual([]);
});
```
（`options` 用 `DEFAULT_STATUS_OPTIONS` 加上假 id、sortOrder 組出來；`id(label)` 取對應 id。）

`build.test.ts`（讀 fixture：`readFileSync(new URL('./__fixtures__/sample.csv', import.meta.url))` → `decodeCsv` → `readCsv` → `autoMapColumns` → 手動補齊 statusMap 中 null 的值，其中 `コーディングテスト不合格` 對到 new draft `{ key: 'n1', label: 'コーディングテスト不合格', stage: 1, color: 'gray' }`）：
```ts
it('builds rows from the fixture', () => {
  const r = buildImport(input());
  expect(r.errors).toEqual([{ line: <会社空白的列的行號>, message: ja.csvImport.companyRequired }]);
  expect(r.added).toBe(11);
  const urlRow = r.payload.rows.find((x) => x.jobUrl.startsWith('https://'))!;
  expect(urlRow.jobTitle).toBe('');
  expect(r.payload.rows.some((x) => x.jobTitle.includes('\n'))).toBe(false);
  expect(r.payload.rows.find((x) => x.industry.startsWith('https://example.com'))!.industry).toBe('https://example.com/');
  expect(r.payload.rows.filter((x) => x.updatedOn === null)).toHaveLength(<更新日空白的有效列數>);
  expect(r.payload.rows.every((x) => x.appliedOn === null)).toBe(true);
  expect(r.payload.newOptions).toHaveLength(1);
  expect(r.preview).toHaveLength(11);
});
it('uses the option stage, the chosen stage for inherit options, and the draft stage', () => { /* 一次面落ち→面接不合格 得 2；まだ→選考辞退(existing, stage: 1) 得 1；コーディングテスト不合格→n1 得 1，status 為 { newKey: 'n1' } */ });
it('a blank status cell maps to the first option instead of erroring', () => { /* 進捗空白的那列在 payload 裡，status 為未応募 */ });
it('skips rows that already exist, unless includeDuplicates', () => {
  const first = buildImport(input());
  const existing = first.payload.rows.map(toApplicationRow); // 測試內的小 helper
  const again = buildImport({ ...input(), existing });
  expect(again.added).toBe(0);
  expect(again.duplicates).toBe(11);
  expect(buildImport({ ...input(), existing, includeDuplicates: true }).added).toBe(11);
});
it('appends extra columns to memo as "header: value"', () => { /* columns 把業界改成 appendMemo；有 memo 的列為 `${memo}\n業界: ${value}` */ });
it('a separate URL column wins over a URL in the job cell', () => { /* 自建 table：職種=https://a.example、求人URL=https://b.example → jobUrl b、jobTitle '' */ });
it('reports over-long text and bad dates as row errors', () => { /* 会社 201 字 → ja.applications.tooLong 訊息；更新日 '来週' → ja.csvImport.invalidDate */ });
it('flags payloads over the size limit', () => { /* 300 列 × memo 5000 字（日文）→ payloadTooLarge true；fixture → false */ });
```

- [x] **Step 3: 執行確認失敗**：`pnpm exec vitest run --project unit src/lib/csv-import` → FAIL。
- [x] **Step 4: 實作 `values.ts`、`build.ts`，補齊 `types.ts`、`ja.csvImport`（`companyRequired`、`invalidDate` 等）。**
- [x] **Step 5: 執行確認通過** → PASS；`pnpm exec tsc --noEmit` 無錯。
- [x] **Step 6: Commit** `feat(csv-import): value mapping and payload building`

實作差異：`duplicates` 只計算真的被略過的重複列（`includeDuplicates` 為 true 時是 0）。最終審查後追加：求人 URL 不是 http／https 的列成為錯誤列（`ja.applications.invalidUrl`）；長度檢查改用 UTF-16 長度（與 server 的 zod 一致）；`payload.newOptions` 只留下有列用到的新選項。

---

### Task 4: server action `importApplications`

**Files:**
- Create: `src/lib/csv-import/payload-schema.ts`, `src/lib/csv-import/actions.ts`, `tests/db/csv-import.test.ts`

**Interfaces:**
- Consumes: `ImportPayload`、`MAX_IMPORT_ROWS`（Task 1、3）；`withUser`、`ensureWritable`、`getOwnedWorkspace`、`getProfile`；`applicationRowColumns`、`statusOptionColumns`（`src/lib/applications/queries.ts`）；`STATUS_COLORS`。
- Produces:
  - `importPayloadSchema`（zod）：`rows` 長度 1〜`MAX_IMPORT_ROWS`；文字欄位依 `TEXT_LIMITS`；`company` trim 後非空；`jobUrl` 空或 http/https；日期 `z.iso.date()` 或 null；`stage` 0〜4；`priority` ∈ `PRIORITY_VALUES`；`newOptions` 最多 50 個，label 1〜50 字、color ∈ `STATUS_COLORS`、stage 0〜4、key 非空且不重複；`status.newKey` 必須是 `newOptions` 裡的 key。
  - `importApplications(workspaceId: string, payload: ImportPayload): Promise<ActionResult & { rows?: ApplicationRow[]; options?: StatusOption[] }>`
    - 檢查順序：`getOwnedWorkspace` → `ensureWritable` → schema（失敗回傳 `firstIssue`）。
    - 同一筆 `withUser` 交易內：讀這個 workspace 的選項；`status.optionId` 不在其中 → `ja.applications.optionNotFound`；新選項 label（trim）與現有重複 → `ja.statusOptions.duplicateLabel`；插入新選項（`sortOrder` 接在現有最大值後，每個 +10）；插入應募（stage：現有選項 stage 非 null 時以選項為準，否則用 row.stage；新選項用 draft.stage）；`updated_at`：`updatedOn` 有值時 `sql\`(${updatedOn}::date)::timestamp at time zone ${timezone}\``（`timezone` 取自 `getProfile()`），否則預設 now()；每筆插入 `status_changes`（`fromLabel: null`、`toLabel`：選項 label）。
    - 錯誤處理照 `src/lib/applications/actions.ts` 的 `ActionError`／`toError` 模式（RLS 錯誤 → `archivedReadOnly`；unique 衝突 `status_options_workspace_id_label_key` → `duplicateLabel`）。
    - 成功：`revalidatePath(\`/workspaces/${id}\`, 'layout')`，回傳 `{ ok: true, rows, options }`（`options` 是寫入後的全部選項，依 sortOrder）。

- [x] **Step 1: 寫 `tests/db/csv-import.test.ts`**（結構照 `tests/db/applications.test.ts`：`createTestUser`、`actAs`、每個測試 `makeWorkspace`、`afterAll` 刪除與 `closeAdmin`）

```ts
it('inserts rows, new options and one history record each', async () => {
  const res = await importApplications(ws.id, payload({
    newOptions: [{ key: 'n1', label: 'テスト不合格', stage: 1, color: 'gray' }],
    rows: [row({ company: 'A社', status: { optionId: ws.options['面接不合格'] }, stage: 0 }), row({ company: 'B社', status: { newKey: 'n1' }, stage: 3 })],
  }));
  expect(res.ok).toBe(true);
  expect(res.rows!.map((r) => [r.company, r.stage])).toEqual([['A社', 2], ['B社', 1]]); // stage 以選項為準
  const [opt] = await admin`select label, stage, sort_order from status_options where workspace_id = ${ws.id} order by sort_order desc limit 1`;
  expect(opt).toMatchObject({ label: 'テスト不合格', stage: 1 });
  const h = await admin`select from_label, to_label from status_changes where application_id in ${admin(res.rows!.map((r) => r.id))} order by to_label`;
  expect(h).toEqual([{ from_label: null, to_label: 'テスト不合格' }, { from_label: null, to_label: '面接不合格' }]);
});
it('uses row.stage for an inherit option (stage null)', async () => { /* 選考辞退 + stage 2 → 2 */ });
it('stores 更新日 as midnight in the user time zone, otherwise now', async () => {
  /* profile timezone 'Asia/Tokyo'（admin 直接 update）；updatedOn '2026-09-12' → updated_at = '2026-09-11T15:00:00Z'；null → 與 now() 相差 < 60 秒；applied_on 為 null */
});
it('rejects options of another workspace and leaves nothing behind', async () => {
  /* other = makeWorkspace；一列用 other 的 optionId、同時帶一個 newOption → optionNotFound；本 workspace 的應募數與選項數不變 */
});
it('rejects a new option label that already exists (after trimming), writing nothing', async () => { /* label ' 内定 ' → duplicateLabel；應募數 0 */ });
it('rejects 301 rows and bad values', async () => { /* 301 列 → ok false；jobUrl 'javascript:x' → invalidUrl；newKey 不存在 → ok false */ });
it('is rejected in an archived workspace', async () => { /* admin 設 archived_at → archivedReadOnly */ });
```

- [x] **Step 2: 執行確認失敗**：`pnpm test --project db tests/db/csv-import.test.ts` → FAIL（模組不存在）。
- [x] **Step 3: 實作 `payload-schema.ts`、`actions.ts`。**
- [x] **Step 4: 執行確認通過** → PASS；`pnpm test` 全部通過。
- [x] **Step 5: 破壞確認**：(a) 把 stage 改成一律用 `row.stage` → 第一個測試失敗；(b) 把新選項的插入移到另一個 `withUser`（不同交易）並放在選項 id 檢查之前 → 「leaves nothing behind」測試失敗（新選項留下來）。各自還原。
- [x] **Step 6: Commit** `feat(csv-import): importApplications server action`

實作差異：最終審查後，變更紀錄的 `to_label` 改用寫入列的 `statusOptionId` 查名稱，不依賴 `INSERT ... RETURNING` 的順序。

---

### Task 5: 對話框與工具列

**Files:**
- Create: `src/app/(app)/workspaces/[workspaceId]/applications/import-dialog.tsx`
- Modify: `toolbar.tsx`（新 prop `onImport: () => void`，在 Filter 那一排加「CSV インポート」按鈕，`readOnly` 時不顯示）、`applications-view.tsx`（開關狀態；成功後 `setRows` 把回傳的 rows 加進去、同步 `confirmed` ref、顯示 notice，並 `router.refresh()` 讓 `options` prop 更新）、`src/messages/ja.ts`、`phase_1.md` 第 7 節

**Interfaces:**
- Consumes: Task 1–4 的全部。
- Produces: `ImportDialog({ workspaceId, options, existing, onClose, onImported }: { workspaceId: string; options: StatusOption[]; existing: ApplicationRow[]; onClose: () => void; onImported: (rows: ApplicationRow[]) => void })`

對話框行為（spec「流程」一節）：
- 外框照 `detail-panel.tsx` 的 fixed overlay＋`role="dialog"`、`aria-modal`、Esc 關閉；寬約 `max-w-4xl`。
- **步驟 1**：`<input type="file" accept=".csv,text/csv">`；`file.size > MAX_FILE_BYTES` → `fileTooLarge`；`decodeCsv(new Uint8Array(await file.arrayBuffer()))` → `readCsv`；錯誤顯示在這一步。成功後 `autoMapColumns`、`autoMapStatus`、`autoMapPriority` 帶入初始值。
- **步驟 2**：左邊欄位對應（每個標題一個 `<select>`，選項是所有 `ImportTarget` 的日文名稱，加上該欄前兩個非空值當範例）；右邊進捗與順位的值對應。進捗每個值一個 `<select>`：現有選項＋「新しい選項として追加」；選了新增就顯示名稱輸入（預設 CSV 值）與到達階段 `<select>`（`STAGES`，預設応募済）；對到 stage 為 null 的現有選項時，顯示到達階段 `<select>`（預設応募済）。`mappingProblems`、`newOptionProblems`、進捗／順位仍有 null 時，顯示問題清單並停用「次へ」。進捗或順位沒有對應欄位時，不顯示該值區塊（順位一律普通）。
- **步驟 3**：`buildImport` 結果：「追加 N 件・重複スキップ N 件・エラー N 件」、`重複も追加する` 勾選框、錯誤列清單（行號＋原因）、預覽表（会社、職種、求人URL、進捗、順位、更新日）。`added === 0` 或 `payloadTooLarge` 時停用確認（後者顯示拆檔訊息）。確認時 `safeCall(() => importApplications(...))`；失敗把 `error` 顯示在這一步、不關閉；成功呼叫 `onImported(res.rows)` 後關閉。

- [x] **Step 1: 實作 `import-dialog.tsx`、工具列按鈕、`applications-view.tsx` 接線、訊息。**
- [x] **Step 2: 更新 `phase_1.md` 第 7 節**：入口改成「應募列表工具列的『CSV インポート』」；「上限 5 MB、1,000 列」改成「上限 5 MB、300 列（超過時提示拆成多個檔案）」；值的對應補一句「職種欄逐格判斷：http／https 網址存成求人 URL，其他存成職種名稱」；重複規則改成「会社＋職種名稱＋求人 URL 都相同」。
- [x] **Step 3: 檢查**：`pnpm exec tsc --noEmit`、`pnpm lint`、`pnpm test` 全部通過。
- [x] **Step 4: 手動確認**（dev server：localhost:3000 已開就用使用者的，否則自己開、檢查完關掉）：用 fixture 匯入一個新 workspace — 對應頁帶入 7 個欄位、4 個進捗值待選；選完後預覽顯示「追加 11・エラー 1」；確認後列表多 11 筆、統計卡片更新、新選項出現在進捗下拉；同一檔案再匯入一次 → 「追加 0・重複スキップ 11」且確認按鈕停用；封存的 workspace 看不到按鈕。
- [x] **Step 5: Commit** `feat(csv-import): import dialog in the applications toolbar`

實作差異：Step 4 的手動確認交給使用者（使用者自己開 dev server 做人工確認）；controller 跑了 `pnpm build` 確認可以編譯。第 2 步的面板拆到 `import-mapping-step.tsx`。結果摘要以關閉對話框後的列表通知顯示，不在對話框內。

全分支審查後補充：`tests/db/csv-import.test.ts` 加上「交易中途失敗」的測試（測試專用 trigger 讓應募 insert 在新選項寫入後失敗，確認新選項、應募、變更紀錄都不留下；把新選項改成在交易外寫入時這個測試會失敗）；301 列與未知 newKey 的測試改成檢查錯誤訊息。使用者已在瀏覽器手動確認匯入流程。
