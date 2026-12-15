# 應募來源（応募経路）選項 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把應募的自由輸入欄位 `channel` 換成每個 workspace 可以自己管理的「來源」選項，可以篩選、排序，刪除選項時應募變成未設定。

**Architecture:** 新增 `source_options` 表格（結構照 `status_options`，沒有 stage），`applications.source_option_id` 用複合外鍵 `on delete set null (source_option_id)`。管理頁、保存 action、草稿函式照進捗選項的做法。列表、詳細側欄、篩選、CSV 匯入把 `channel` 換成來源。

**Tech Stack:** Next.js 16、Drizzle ORM、postgres.js、dbmate、Vitest、TanStack Table v9、zod。

**Spec:** `docs/superpowers/specs/2026-12-14-application-source-design.md`

## Global Constraints

- 新增一個 migration：`db/migrations/20261214000001_source_options.sql`。不改 baseline（已套用到 Neon）。
- 不做資料轉換。`applications.channel` 直接刪掉。
- 預設來源（新 workspace）：`自己応募` 是 green，`LinkedInヘッドハンター` 是 blue，依序 sort_order 10、20。
- 選項名稱 1–50 字（trim 後），同一個 workspace 內不能重複。顏色用 `STATUS_COLORS`。
- 刪除來源：應募留著，`source_option_id` 變 null。進捗選項的行為（使用中不能刪）不能改變。
- 刪除來源時，被清空的應募 `updated_at` 會被 trigger 更新。使用者決定先不改 trigger。
- 來源選項可以是 0 個（和進捗不同：進捗至少要 1 個）。
- CSV 匯入：依名稱（trim 後完全相同）比對；找不到就新增，顏色 gray、排在最後；空白是未設定；超過 50 字是該列的錯誤。
- 畫面文字是日文，放在 `src/messages/ja.ts`。側邊欄的 tab 名稱：`応募経路の選択肢`，路徑 `/workspaces/[workspaceId]/source-options`。
- 本機 DB 要先 `pnpm db:migrate`。`pnpm db:check` 必須通過。
- 寫 Next 的程式前先讀 `node_modules/next/dist/docs/` 對應的說明（AGENTS.md）。

## Review Focus

1. 刪除使用中的來源：應募還在、來源變 null，其他欄位不變（`updated_at` 會因為 trigger 變新，這是可以接受的）。→ Task 2 的 db 測試。
2. 用別的 workspace 的來源 id 更新應募：要被拒絕，顯示「選択肢が見つかりません」，不是一般錯誤。→ Task 3 的 db 測試。
3. 儲存的檢視篩選了一個已經刪掉的來源：讀取時要移除那個 id，不能變成「什麼都篩不到」；「未設定」要保留。→ Task 3 的 unit 測試。
4. CSV 裡同一個新來源出現在很多列（有的前後有空白）：只新增一個選項。→ Task 4 的 db 測試。
5. 封存的 workspace：保存來源選項要被拒絕。→ Task 2 的 db 測試。

---

### Task 1: DB、資料型別、移除 channel、預設來源

**Files:**
- Create: `db/migrations/20261214000001_source_options.sql`
- Modify: `src/lib/db/schema.ts`、`src/lib/applications/{types,queries,constants,schemas}.ts`、`src/lib/workspaces/{defaults,actions}.ts`
- Modify（只移除 channel）：`src/app/(app)/workspaces/[workspaceId]/applications/{applications-table,detail-panel}.tsx`、`src/lib/csv-import/{types,columns,build,payload-schema,actions}.ts`、`src/messages/ja.ts`、相關的現有測試
- Modify: `tests/helpers/db.ts`
- Test: `tests/db/source-options.test.ts`（新）、`tests/db/workspaces.test.ts`

**Interfaces:**
- Produces:
  - `type SourceOption = { id: string; label: string; color: string; sortOrder: number }`（`src/lib/applications/types.ts`）
  - `ApplicationRow` 拿掉 `channel`，加上 `sourceOptionId: string | null`
  - `sourceOptionColumns`（`src/lib/applications/queries.ts`，select 用）
  - `DEFAULT_SOURCE_OPTIONS: readonly { label: string; color: string; sortOrder: number }[]`（`src/lib/workspaces/defaults.ts`）
  - `makeWorkspace` 的回傳值多一個 `sources: Record<string, string>`（label → id）
  - `COLUMN_IDS` 裡的 `'channel'` 換成 `'source'`（位置不變，最後一個）；`DEFAULT_HIDDEN_COLUMNS` 不含 `'source'`；`TEXT_LIMITS` 拿掉 `channel`
  - `ja.applications.columns.source = '応募経路'`（取代 `channel`）

- [x] **Step 1: 寫失敗的測試**

`tests/db/source-options.test.ts`（DB 層，用 admin 連線準備資料、`actAs` 切換使用者）：
- `deleting a source sets applications to unset`：建一筆應募用 `ws.sources['自己応募']`，admin 刪掉這個來源 → 應募還在，`source_option_id` 是 null。
- `rejects a source of another workspace`：admin 插入應募，`source_option_id` 用另一個 workspace 的來源 → 外鍵錯誤（`23503`）。
- `another user cannot see sources`：U2 用 `withUser` 讀 `source_options` 讀不到 U 的。
- `archived workspace is read-only`：封存後，`withUser` 插入來源被 RLS 擋下。

`tests/db/workspaces.test.ts` 的 `createWorkspace` 測試加上：
```ts
expect(await admin`select label, color, sort_order from source_options where workspace_id = ${id} order by sort_order`)
  .toEqual([
    { label: '自己応募', color: 'green', sort_order: 10 },
    { label: 'LinkedInヘッドハンター', color: 'blue', sort_order: 20 },
  ]);
```

- [x] **Step 2: 執行，確認失敗**

Run: `pnpm vitest run tests/db/source-options.test.ts tests/db/workspaces.test.ts`
Expected: FAIL（`source_options` 不存在）

- [x] **Step 3: 寫 migration**

`-- migrate:up`：
- `source_options`：`id uuid pk default gen_random_uuid()`、`workspace_id uuid not null references workspaces on delete cascade`、`label text not null check (length(btrim(label)) between 1 and 50)`、`color text not null`、`sort_order int not null`、`unique (workspace_id, label)`、`constraint source_options_workspace_id_id_key unique (workspace_id, id)`；索引 `(workspace_id, sort_order)`。
- RLS 和四個 policy 照 baseline 的 `status_options`（名稱換成 `source_options_*`），`revoke all ... from public`，`grant select, insert, update, delete ... to app_user`。
- `alter table applications add column source_option_id uuid`，外鍵：
  ```sql
  foreign key (workspace_id, source_option_id)
    references public.source_options (workspace_id, id) on delete set null (source_option_id)
  ```
- `alter table applications drop column channel`。

`-- migrate:down`：反過來（加回 `channel text not null default '' check (length(channel) <= 100)`、刪欄位、刪表格）。

- [x] **Step 4: 更新程式**

- `schema.ts` 加上 `sourceOptions`，`applications` 拿掉 `channel`、加上 `sourceOptionId: uuid('source_option_id')`。
- 照上面 Interfaces 改型別、columns、constants。`createWorkspace` 在同一筆交易裡插入 `DEFAULT_SOURCE_OPTIONS`；`makeWorkspace` 也插入並回傳 `sources`。
- 把 `channel` 從表格（textColumn 的 id 清單）、詳細側欄（`応募経路` 那一列先拿掉，Task 3 會換成來源）、CSV 匯入（`ImportTarget`、`HEADER_WORDS`、`build`、`payload-schema`、`actions`）拿掉。CSV 的 `応募経路` 等欄名暫時不對應（Task 4 處理）。
- 現有測試裡用到 `channel` 的地方跟著改。

- [x] **Step 5: 套用並確認**

Run: `pnpm db:migrate && pnpm db:check && pnpm test`
Expected: migration 套用成功；`schema.ts matches DB (12 tables)`；全部測試通過。

- [x] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: 新增 source_options，應募改用 source_option_id 取代 channel (#18)"
```

---

### Task 2: 來源選項的管理頁

**Files:**
- Create: `src/lib/source-options/{actions,queries,draft}.ts`、`src/lib/source-options/draft.test.ts`
- Create: `src/app/(app)/workspaces/[workspaceId]/source-options/{page,source-options-editor}.tsx`、`source-options-editor.test.tsx`
- Modify: `src/lib/status-options/draft.ts`（`moveOption`、`removeOption`、`restoreOption` 改成泛型）、`status-options-editor.tsx`（export `ColorSelect`）、`src/components/app-shell/sidebar.tsx`、`src/messages/ja.ts`
- Test: `tests/db/source-options.test.ts`

**Interfaces:**
- Consumes: Task 1 的 `SourceOption`、`sourceOptionColumns`、`makeWorkspace().sources`
- Produces:
  - `type SaveSourceOptionsInput = { options: Array<{ id?: string; label: string; color: string }>; deleteIds: string[] }`
  - `saveSourceOptions(workspaceId: string, input: SaveSourceOptionsInput): Promise<ActionResult & { options?: SourceOption[] }>`
  - `listSourceOptionsWithCounts(workspaceId: string): Promise<{ options: SourceOption[]; counts: Record<string, number> }>`
  - `source-options/draft.ts`：`SourceDraftOption`（`DraftOption` 拿掉 `stage`）、`toDraft`、`toPayload`、`isDirty`，和進捗版同樣的行為
  - `moveOption/removeOption/restoreOption<T extends { rowKey: string; id: string | null; deleted: boolean }>(draft: T[], rowKey: string, …): T[]`
  - `ja.nav.sourceOptions = '応募経路の選択肢'`；`ja.sourceOptions`：`section`（同 nav）、`description`、`unset: '未設定'`、`deleteUnsetsConfirm: (n: number) => \`${n} 件の応募が未設定になります。削除しますか？\``、`inUse` 等共用字串直接用 `ja.statusOptions` 的

- [x] **Step 1: 寫失敗的測試**

`tests/db/source-options.test.ts` 加上 `describe('saveSourceOptions')`，寫法照 `tests/db/status-options.test.ts`（`base()`、`expectRejected()`）：
- `saves additions, edits, reorder and deletions in one call`：sort_order 依序是 10、20、30…
- `deleting a source in use clears it from applications`：應募的 `source_option_id` 變 null，應募還在
- `allows saving zero options`：`{ options: [], deleteIds: [兩個預設的 id] }` → ok，表格是空的
- `swaps two labels`
- `rejects a duplicate label after trimming` → `ja.statusOptions.duplicateLabel`，選項不變
- `rejects a list that does not match the current options` → `ja.statusOptions.notFound`（少一個、多一個、別的 workspace 的 id）
- `rejects invalid values`（空名稱、51 字、不認得的顏色）
- `is rejected in an archived workspace` → `ja.workspace.archivedReadOnly`

`source-options/draft.test.ts`：`toPayload` 會 trim、不含 stage、新增的沒有 id、刪除的放進 `deleteIds`；`isDirty` 只差空白時是 false。

`source-options-editor.test.tsx`（`window.confirm` 用 `vi.spyOn` 控制）：
- 刪掉一個 `counts` 是 3 的選項、按保存 → `confirm` 收到 `'3 件の応募が未設定になります。削除しますか？'`；回傳 false 時不呼叫 `saveSourceOptions`
- 刪掉沒在使用的選項 → 不跳 confirm，直接保存
- 沒有「到達段階」的下拉選單

- [x] **Step 2: 執行，確認失敗**

Run: `pnpm vitest run tests/db/source-options.test.ts src/lib/source-options "src/app/(app)/workspaces/[workspaceId]/source-options"`
Expected: FAIL（模組不存在）

- [x] **Step 3: 實作**

- `saveSourceOptions` 照 `saveStatusOptions`：同一筆交易、清單必須剛好涵蓋目前所有選項、名稱暫時改名避免互換時撞 unique、sort_order 是 `(i + 1) * 10`。差別：沒有 stage；`options` 可以是空陣列；刪除時不檢查使用中（外鍵會清空）。錯誤訊息用 `ja.statusOptions` 的；unique 違反的 constraint 名稱是 `source_options_workspace_id_label_key`。
- 編輯器照 `StatusOptionsEditor`，去掉 stage；刪除使用中的選項不禁止，列上顯示 `ja.statusOptions.inUse(n)`；保存時若刪除的選項使用筆數合計 N > 0，先 `window.confirm(deleteUnsetsConfirm(N))`。`useLeaveGuard` 從 `../status-options/use-leave-guard` import。
- `page.tsx` 照 `status-options/page.tsx`。
- 側邊欄在 `statusOptions` 後面加 `${base}/source-options`。

- [x] **Step 4: 執行，確認通過**

Run: `pnpm test`
Expected: 全部通過（包含原本的 `status-options` 測試，確認進捗選項的行為沒變）

- [x] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: 應募経路の選択肢 管理頁 (#18)"
```

---

### Task 3: 列表、詳細側欄、篩選

**Files:**
- Modify: `src/lib/applications/{schemas,view,queries,actions,table-features}.ts`
- Modify: `src/app/(app)/workspaces/[workspaceId]/applications/{page,applications-view,applications-table,detail-panel,toolbar}.tsx`
- Test: `src/lib/applications/{view,schemas,table-features}.test.ts`、`tests/db/applications.test.ts`

**Interfaces:**
- Consumes: Task 1 的 `SourceOption`、`sourceOptionColumns`、`ApplicationRow.sourceOptionId`
- Produces:
  - `NO_SOURCE = 'none'`（`src/lib/applications/constants.ts`）：篩選和選單裡代表「未設定」
  - `viewFiltersSchema.sourceOptionIds: z.array(z.string()).optional()`
  - `parseViewState(raw, optionIds, sourceOptionIds: readonly string[])`：移除不存在的來源 id，保留 `NO_SOURCE`
  - `applicationPatchSchema.sourceOptionId: z.uuid().nullable()`
  - `loadApplicationsPage` 回傳值多 `sourceOptions: SourceOption[]`（依 sort_order）
  - `TableContext.sourceOptions: SourceOption[]`
  - `sourceRankAccessor(order: Map<string, number>) => (r: ApplicationRow) => number | undefined`（`table-features.ts`；null 回傳 undefined，配合 `sortUndefined: 'last'`）

- [x] **Step 1: 寫失敗的測試**

- `view.test.ts`：
  - `filterRows` 用 `{ sourceOptionIds: [A] }` 只留來源 A 的列
  - `{ sourceOptionIds: [NO_SOURCE] }` 只留未設定的列
  - `{ sourceOptionIds: [A, NO_SOURCE] }` 兩種都留（OR），再加 `priorities` 時是 AND
- `schemas.test.ts`：`parseViewState` 收到 `sourceOptionIds: [已刪除的 id, NO_SOURCE]` → `[NO_SOURCE]`；只有已刪除的 id → 欄位被拿掉
- `table-features.test.ts`：照現有的 appliedOn 排序測試，來源依選項順序排，未設定的在升冪、降冪都排最後
- `tests/db/applications.test.ts`：
  - `updateApplication` 設定 `sourceOptionId`，再設成 null → 回傳的 row 都對
  - 用別的 workspace 的來源 id → `{ ok: false, error: ja.applications.optionNotFound }`
  - 不是 uuid → 驗證錯誤

- [x] **Step 2: 執行，確認失敗**

Run: `pnpm vitest run src/lib/applications tests/db/applications.test.ts`
Expected: FAIL

- [x] **Step 3: 實作**

- `updateApplication` 的 `toError`：`pg?.code === '23503'` → `ja.applications.optionNotFound`。
- 表格新增 `source` 欄（`helper.accessor('sourceOptionId', { id: 'source', … })`）：`BadgeSelect`，選項是全部來源加上最後一個 `{ value: NO_SOURCE, label: ja.sourceOptions.unset, color: 'gray' }`；值 null 時傳 `NO_SOURCE`；選 `NO_SOURCE` 時 patch `{ sourceOptionId: null }`。排序用 `sourceRankAccessor` 加 `sortUndefined: 'last'`。寬度 140。
- 詳細側欄在原本 `応募経路` 的位置放同樣的 `BadgeSelect`。
- 篩選列加一個「応募経路」欄位：`Checks` 列出全部來源和「未設定」；`isActive`、`clearField`、`summary` 跟著加。
- `page.tsx`、`applications-view.tsx` 把 `sourceOptions` 傳下去。

- [x] **Step 4: 執行，確認通過**

Run: `pnpm test && pnpm lint`
Expected: 全部通過

- [x] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: 應募列表可以設定、排序、篩選應募経路 (#18)"
```

---

### Task 4: CSV 匯入來源

**Files:**
- Modify: `src/lib/csv-import/{types,columns,build,payload-schema,actions}.ts`
- Test: `src/lib/csv-import/{columns,build}.test.ts`、`tests/db/csv-import.test.ts`

**Interfaces:**
- Consumes: Task 1 的 `sourceOptions` 表格、`makeWorkspace().sources`
- Produces:
  - `ImportTarget` 加上 `'source'`；`HEADER_WORDS.source = ['応募経路', 'Channel', 'Source', '管道']`
  - `ImportRow.source: string`（trim 後的名稱，`''` 是未設定）

- [x] **Step 1: 寫失敗的測試**

- `columns.test.ts`：`autoMapColumns(['会社', '応募経路'])` → `['company', 'source']`；`Source` 也對應到 `source`。
- `build.test.ts`：
  - 來源欄 `' 自己応募 '` → `row.source === '自己応募'`；空白 → `''`
  - 51 字 → 該列的錯誤 `ja.statusOptions.labelTooLong`，其他列照常
- `tests/db/csv-import.test.ts`：
  - `matches existing sources by label and creates missing ones once`：三列分別是 `自己応募`、`Wantedly`、`Wantedly`（payload 已 trim）→ 第一列連到既有的 `自己応募`；`Wantedly` 只新增一個，顏色 gray，sort_order 比現有最大值大；兩列都連到它
  - 空白 → `source_option_id` 是 null
  - 匯入失敗（例如之後的寫入出錯）時，新增的來源也一起 rollback

- [x] **Step 2: 執行，確認失敗**

Run: `pnpm vitest run src/lib/csv-import tests/db/csv-import.test.ts`
Expected: FAIL

- [x] **Step 3: 實作**

- `build`：`source: get('source')`，長度檢查用 50（RowError，`ja.statusOptions.labelTooLong`）。
- `payload-schema`：`source: z.string().trim().max(50, …)`。
- `importApplications`：在同一筆交易裡讀出既有來源，收集 payload 裡不在既有名稱中的不重複名稱，依出現順序插入（gray、sort_order 接在最大值後面每個 +10），再把每列的名稱對到 id（`''` → null）。

- [x] **Step 4: 執行，確認通過**

Run: `pnpm test`
Expected: 全部通過

- [x] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: CSV 匯入應募経路，找不到的選項自動新增 (#18)"
```

---

### Task 5: 文件與最後確認

**Files:**
- Modify: `phase_1.md`（資料表的 applications 欄位把 `channel` 換成 `source_option_id`、新增 `source_options` 一列；預設隱藏欄位的說明拿掉應募経路；畫面清單加上來源選項頁）

- [x] **Step 1: 更新 `phase_1.md`**

- [x] **Step 2: 最後確認**

Run: `pnpm lint && pnpm test && rm -rf .next && pnpm build`
Expected: 全部通過

- [x] **Step 3: Commit**

```bash
git add -A && git commit -m "docs: phase_1 加上應募経路選項 (#18)"
```

- [ ] **Step 4: 使用者手動確認（使用者自己啟動 dev server）**

- 新建 workspace，來源頁有 `自己応募`（綠）、`LinkedInヘッドハンター`（藍）
- 列表和詳細側欄切換來源、改回未設定
- 篩選「未設定」和某個來源
- 刪除使用中的來源，確認提醒的件數，刪除後那些應募變成未設定
- CSV 匯入一個有「応募経路」欄的檔案
- 部署前對 Neon 跑 migration（README 的步驟）

---

## 實作時和計劃不同的地方

- **Task 1**：migration 另外加了 `grant update (source_option_id) on applications to app_user`。baseline 的 applications 是欄位層級的 update 權限，不加的話 app 改不了來源。
- **Task 2**：`ColorSelect` 移到 `src/components/color-select.tsx`，進捗和來源的編輯器都從這裡 import。計劃原本寫從 `status-options-editor.tsx` export，但那樣會連帶載入進捗的 server action，元件測試無法執行。
- **Task 3**：`parseViewState` 的第三個參數 `sourceOptionIds` 是必填，現有測試補上 `[]`。選填的話，呼叫端忘了傳會把所有來源篩選丟掉。

## 最後 review 提到、先不處理的小問題

- 本機舊的儲存檢視裡有 `channel` 欄位時，欄位設定和排序會整段退回預設。正式環境沒有資料，只影響本機。
- CSV 匯入新增來源後，畫面重新取得選項前，那些儲存格會短暫空白。
- CSV 匯入的同時在別的分頁新增同名來源，會顯示一般錯誤而不是「名稱重複」。
- `sourceOptionId` 不是 uuid 時，錯誤訊息是 zod 的英文預設訊息（只有竄改請求才會遇到）。
- CSV 匯入的 DB 測試沒有前後空白的列（trim 在 payload schema 做，已有 build 的測試）。
- 設計文件寫「拖曳排序」，實作是 ↑↓ 按鈕，和進捗選項一致。
- 刪除確認的件數用的是頁面載入時的數字，別的分頁之後再指定的不會算進去（外鍵仍會正確清空）。
