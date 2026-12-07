# 進捗選項：一次儲存、獨立頁面 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 進捗選項的編輯器移到獨立頁面，改成在瀏覽器端編輯草稿、按「保存」一次送出；使用中的選項不能刪除。

**Architecture:** 草稿的純函式（`draft.ts`）負責「草稿 ↔ 原始清單 ↔ payload」；一個新的 server action `saveStatusOptions` 在一筆交易裡比對並寫入，取代現有 4 個 action；新頁面 `/workspaces/[workspaceId]/status-options` 放編輯器，左側導覽加一項，workspace 設定頁拿掉這個區塊。

**Tech Stack:** Next.js 16 App Router、drizzle（`withUser`）、zod、vitest（unit／db／component）、Testing Library。

**Spec:** `docs/superpowers/specs/2026-12-07-status-options-batch-save-design.md`

## Global Constraints

- 回覆使用者用繁體中文；UI 文字是日文，放在 `src/messages/ja.ts`；程式註解用中文；LF 換行。
- 資料存取一律經過 `withUser`；寫入前 `getOwnedWorkspace` → `ensureWritable` → zod。
- 選項 label：trim 後 1〜50 字；stage 為 0〜4 或 null；color 在 `STATUS_COLORS`。
- 交易內任何一步失敗就整批不寫（spec「伺服器」第 1〜9 步）。
- 使用中的選項不能刪除；選項至少保留 1 個。
- `sort_order` 依陣列順序重寫為 10、20、30…。
- 舊的 `createStatusOption`、`updateStatusOption`、`moveStatusOption`、`deleteStatusOption` 移除。
- 不改既有 migration。
- dev server：自己檢查時可以開，檢查完關掉；人工確認交給使用者。

## Review Focus

1. **名稱互換**（A→B、B→A 同時保存）：要成功，不能撞到 `unique (workspace_id, label)`。→ Task 2 測試。
2. **編輯中別處把應募改成要刪除的選項**：整批拒絕，顯示選項名稱，什麼都沒寫。→ Task 2 測試。
3. **畫面資料過時**（別的分頁刪了／新增了選項）：清單對不上 → `notFound`，什麼都沒寫。→ Task 2 測試。
4. **新增後還沒保存就移動、刪除、再按「変更を破棄」**：草稿正確回到原狀、`isDirty` 為 false。→ Task 1 測試。
5. **有未保存修改時點左側導覽**：跳確認，取消就留在原頁。→ Task 3 測試。

## File Structure

| 檔案 | 責任 |
| --- | --- |
| Create `src/lib/status-options/draft.ts`（＋`draft.test.ts`） | 草稿型別與純函式 |
| Modify `src/lib/status-options/actions.ts` | 只留 `saveStatusOptions` |
| Rewrite `tests/db/status-options.test.ts` | `saveStatusOptions` 的 db 測試 |
| Create `src/app/(app)/workspaces/[workspaceId]/status-options/page.tsx` | 新頁面 |
| Move+rewrite `settings/status-options-editor.tsx` → `status-options/status-options-editor.tsx`（＋`status-options-editor.test.tsx`） | 草稿式編輯器 |
| Create `src/app/(app)/workspaces/[workspaceId]/status-options/use-leave-guard.ts` | 未保存時的離開提醒 |
| Modify `settings/page.tsx`、`src/components/app-shell/sidebar.tsx`、`src/messages/ja.ts`、`phase_1.md` | 移除區塊、導覽、訊息、規格 |

---

### Task 1: 草稿的純函式

**Files:**
- Create: `src/lib/status-options/draft.ts`
- Test: `src/lib/status-options/draft.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type DraftOption = {
    rowKey: string;            // React key：既有選項用 id，新增的用 `new-${n}`
    id: string | null;         // 新增的為 null
    label: string; stage: number | null; color: string;
    deleted: boolean;          // 只有既有選項會是 true（削除予定）
  };
  export type SaveStatusOptionsInput = {
    options: Array<{ id?: string; label: string; stage: number | null; color: string }>;
    deleteIds: string[];
  };
  export function toDraft(options: StatusOption[]): DraftOption[];
  export function toPayload(draft: DraftOption[]): SaveStatusOptionsInput; // label 會 trim；deleted 的進 deleteIds；新增的不帶 id
  export function isDirty(draft: DraftOption[], original: StatusOption[]): boolean; // toPayload(draft) 與 toPayload(toDraft(original)) 不同
  export function moveOption(draft: DraftOption[], rowKey: string, dir: 'up' | 'down'): DraftOption[]; // 已在頭／尾就原樣回傳
  export function removeOption(draft: DraftOption[], rowKey: string): DraftOption[]; // 新增的直接拿掉；既有的標 deleted
  export function restoreOption(draft: DraftOption[], rowKey: string): DraftOption[];
  ```
- `SaveStatusOptionsInput` 也是 Task 2 action 的參數型別（從 `draft.ts` import，`actions.ts` 是 `'use server'`，只能 export async function 與型別）。

- [x] **Step 1: 寫測試** `draft.test.ts`（用 3 個選項的 fixture：未応募／書類審査中／選考辞退(stage null)）：
  - `toPayload(toDraft(opts))` 等於 `{ options: opts.map(({id,label,stage,color}) => ({id,label,stage,color})), deleteIds: [] }`，且 `isDirty(toDraft(opts), opts)` 為 false。
  - 改 label 為 `' 書類選考 '` → payload 裡是 `'書類選考'`、`isDirty` true；改回 `'書類審査中 '`（只多空白）→ `isDirty` false。
  - `moveOption` 第一個往上 → 原樣；第二個往上 → 順序互換、`isDirty` true。
  - 新增一列（`{rowKey:'new-1', id:null, ...}`）→ payload 那一項沒有 `id` 這個 key（`expect(p.options.at(-1)).not.toHaveProperty('id')`）。
  - `removeOption` 新增的那列 → 從草稿消失；`removeOption` 既有的 → `deleted: true`、出現在 `deleteIds`、不在 `options`；`restoreOption` 後 `isDirty` false。
  - Review Focus 4：新增 → 移到最上 → 刪除該新增列 → `isDirty(draft, opts)` 為 false。
- [x] **Step 2: 跑** `pnpm vitest run src/lib/status-options/draft.test.ts` → FAIL（模組不存在）。
- [x] **Step 3: 實作 `draft.ts`**（純函式、回傳新陣列，不改原陣列）。
- [x] **Step 4: 跑同一指令** → PASS。
- [x] **Step 5: Commit** `feat(status-options): draft helpers for batch editing`

### Task 2: `saveStatusOptions` server action

**Files:**
- Modify: `src/lib/status-options/actions.ts`（刪掉 4 個舊 action 與 `applyStatusChange`、`getProfile`、`todayIn` 等不再用的 import）
- Modify: `src/messages/ja.ts`（`statusOptions` 加 `inUseCannotDelete: (label: string) => string`；刪 `reassignLabel`、`reassignRequired`、`confirmDelete`、`confirmDeleteUnused`——Task 3 也不再用）
- Rewrite: `tests/db/status-options.test.ts`

**Interfaces:**
- Consumes: `SaveStatusOptionsInput`（Task 1）。
- Produces: `export async function saveStatusOptions(workspaceId: string, input: SaveStatusOptionsInput): Promise<ActionResult & { options?: StatusOption[] }>`；成功回傳依 sort_order 排好的全部選項。

處理順序照 spec「伺服器」1〜9。補充：
- zod：`options` 每項用現有 `optionInputSchema` 加 `id: z.string().regex(UUID_PATTERN).optional()`；`options.min(1, { error: t.lastOne })`；`deleteIds: z.array(z.string().regex(UUID_PATTERN))`。
- 第 2 步：id 重複、缺少、多出（含別的 workspace 的 id）一律 `t.notFound`。
- 第 4 步：用 `select status_option_id, count(*) … where status_option_id in deleteIds group by`；第一個在用的選項的 label 帶進 `t.inUseCannotDelete(label)`。
- 第 6 步暫時名稱：用 `~${id}`（37 字，符合 1〜50），只對 label 有變的選項先改。
- 第 4 步檢查之後、刪除之前才被改成在用的極短競態，由外鍵 `on delete restrict` 擋下；`toError` 不特別處理，回傳 `ja.common.unexpectedError`（交易照樣 rollback）。測試不涵蓋這個競態。

- [x] **Step 1: 改寫 db 測試**（沿用現有檔案的 `options()`、`addApp`、`beforeEach makeWorkspace`；`base()` = 目前 12 個選項原樣轉成 payload）：
  - `saves additions, edits, reorder and deletions in one call`：新增 `{label:' カジュアル面談 ', stage:1, color:'yellow'}` 放第 1 位、`書類審査中` 改成 `{label:'書類選考', stage:2, color:'pink'}`、刪除 `内定辞退`；回傳 `ok:true`，`options()` 的 label 順序與 payload 相同、`sort_order` 為 `[10,20,…]`、第 1 個是 `カジュアル面談`、`内定辞退` 不存在；回傳的 `options` 與資料庫一致。
  - `does not recalculate applications when a stage changes`：`addApp('書類審査中',1)` 後把它的 stage 改 2 → 應募的 stage 仍是 1。
  - `swaps two labels`（Review Focus 1）：`一次面接`↔`二次面接` 互換 → `ok:true`，兩個 id 的 label 互換。
  - 每個拒絕的情況都斷言完整的 `{ ok:false, error }` 且 `options()` 與呼叫前 `toEqual`：
    - 新 label `' 内定 '` → `t.duplicateLabel`
    - 刪除在用的 `書類審査中`（先 `addApp`）→ `t.inUseCannotDelete('書類審査中')`（Review Focus 2），並在同一包放一個新增，確認新增也沒寫入
    - payload 漏掉 `未応募`（既不在 options 也不在 deleteIds）→ `t.notFound`（Review Focus 3）
    - 多一個別的 workspace 的 id（`makeWorkspace(U,'別')`）→ `t.notFound`
    - 同一個 id 出現兩次 → `t.notFound`
    - `options: []`、全部放進 `deleteIds` → `t.lastOne`
    - 封存的 workspace → `ja.workspace.archivedReadOnly`
- [x] **Step 2: 跑** `pnpm vitest run tests/db/status-options.test.ts` → FAIL（`saveStatusOptions` 不存在）。
- [x] **Step 3: 實作** `saveStatusOptions`、刪除舊 action、更新 `ja.ts`。
- [x] **Step 4: 跑同一指令** → PASS；`pnpm exec tsc --noEmit` 只剩 `settings/status-options-editor.tsx` 引用舊 action 的錯誤（Task 3 處理）。
- [x] **Step 5: Commit** `feat(status-options): saveStatusOptions replaces per-change actions`

### Task 3: 新頁面與草稿式編輯器

**Files:**
- Create: `src/app/(app)/workspaces/[workspaceId]/status-options/page.tsx`
- Create（由 `settings/status-options-editor.tsx` 搬過來改寫，`git mv`）: `status-options/status-options-editor.tsx`
- Create: `status-options/use-leave-guard.ts`
- Test: `status-options/status-options-editor.test.tsx`
- Modify: `settings/page.tsx`（拿掉進捗選項的 Card 與 `listStatusOptionsWithCounts` import）、`src/components/app-shell/sidebar.tsx`（在 `workspaceSettings` 之前加 `{ href: \`${base}/status-options\`, label: ja.nav.statusOptions }`）、`src/messages/ja.ts`、`phase_1.md`

**Interfaces:**
- Consumes: Task 1 全部；`saveStatusOptions`（Task 2）；`listStatusOptionsWithCounts`（現有）。
- Produces:
  - `StatusOptionsEditor({ workspaceId, options, counts, readOnly }: { workspaceId: string; options: StatusOption[]; counts: Record<string, number>; readOnly: boolean })`
  - `useLeaveGuard(active: boolean, message: string): void`：`active` 時掛 `beforeunload`（`preventDefault`），並在 `document` 上以 capture 監聽 click：目標的最近 `a[href]` 是同源、非 `target=_blank`、且不是同一頁時，`window.confirm(message)` 為 false 就 `preventDefault()`＋`stopPropagation()`。

新訊息（`ja.ts`）：`nav.statusOptions: '進捗の選択肢'`；`statusOptions` 加 `unsaved`（未保存の変更があります）、`save`（保存）、`discard`（変更を破棄）、`saved`（保存しました）、`pendingDelete`（削除予定）、`undoDelete`（元に戻す）、`inUseNoDelete: (n) => \`${n} 件で使用中のため削除できません\``、`leaveConfirm`（保存していない変更があります。このページを離れますか？）。

頁面：`getOwnedWorkspace` → `listStatusOptionsWithCounts`；`<h1>{ja.statusOptions.section}</h1>`，Card 裡放編輯器，`readOnly={Boolean(ws.archivedAt)}`。

編輯器行為（spec「畫面」）：
- `draft` state 由 `toDraft(options)` 初始化；`saved` state 存最後一次保存的 `StatusOption[]`（初始為 props）。`isDirty(draft, saved)` 決定是否顯示保存列。
- 每列：Badge、名稱 `Input`（受控）、`StageSelect`、`ColorSelect`、使用筆數、↑↓、刪除。`deleted` 的列淡化（`opacity-50`）、顯示「削除予定」與「元に戻す」，欄位停用。使用中的列刪除按鈕 `disabled`、`title={t.inUseNoDelete(n)}`，並在列內顯示同一段文字。
- 底部新增表單：只加進草稿（`rowKey: new-${counter}`），不呼叫 server。
- 保存列（`isDirty` 時顯示）：「未保存の変更があります」＋「変更を破棄」（`setDraft(toDraft(saved))`）＋「保存」（`safeCall(() => saveStatusOptions(workspaceId, toPayload(draft)))`；成功 → `setSaved(res.options)`、`setDraft(toDraft(res.options))`、顯示 `t.saved`；失敗 → 顯示錯誤、草稿保留）。保存中按鈕停用。
- `useLeaveGuard(isDirty && !readOnly, t.leaveConfirm)`。
- `readOnly`：所有欄位停用，不顯示新增表單與保存列。

- [x] **Step 1: 寫 component 測試** `status-options-editor.test.tsx`（`vi.mock('@/lib/status-options/actions', () => ({ saveStatusOptions: vi.fn() }))`；3 個選項 fixture、`counts = { [書類審査中id]: 2 }`）：
  - 初始沒有「保存」按鈕；改第一列名稱後出現 `ja.statusOptions.unsaved` 與「保存」；按「変更を破棄」後消失、輸入框回到原值。
  - 書類審査中那列的刪除按鈕 `toBeDisabled()`，並顯示 `t.inUseNoDelete(2)`。
  - 刪除未使用的列 → 出現「削除予定」；按「元に戻す」→ 保存列消失。
  - 按「保存」→ `saveStatusOptions` 以 `toPayload` 的結果被呼叫一次；mock 回 `{ ok:true, options:[...] }` 後保存列消失、顯示 `t.saved`；mock 回 `{ ok:false, error:'x' }` 時顯示 `x`、保存列仍在。
  - Review Focus 5：有未保存修改時，render 一個 `<a href="/elsewhere">` 在編輯器外，`vi.spyOn(window, 'confirm').mockReturnValue(false)`，點擊 → `confirm` 被呼叫且事件 `defaultPrevented`；沒有修改時點擊不呼叫 `confirm`。
  - `readOnly` 時沒有新增表單、輸入框 `disabled`。
- [x] **Step 2: 跑** `pnpm vitest run --project component` → 新測試 FAIL。
- [x] **Step 3: 實作** 頁面、編輯器、`use-leave-guard.ts`、sidebar、設定頁、`ja.ts`。
- [x] **Step 4: 更新 `phase_1.md`**（照 spec「與現在不同之處」下方的清單：第 2、3、4、8 節）。
- [x] **Step 5: 檢查**：`pnpm exec tsc --noEmit`、`pnpm lint`、`pnpm test`、`pnpm build` 全部通過；`grep -rn "reassign\|moveStatusOption\|createStatusOption\|updateStatusOption\|deleteStatusOption" src tests` 沒有結果。
- [x] **Step 6: 手動確認交給使用者**（使用者自己開 dev server）：左側導覽有「進捗の選択肢」、設定頁沒有這個區塊；改名＋新增＋移動＋刪除後按保存，重新整理後結果一致，列表的進捗下拉順序也跟著變；使用中的選項不能刪；有未保存修改時點導覽會跳確認；封存的 workspace 只能看。
- [x] **Step 7: Commit** `feat(status-options): own page with batch save`

實作差異：Step 6 的手動確認交給使用者（使用者自己開 dev server）；controller 跑了 `pnpm build` 確認可以編譯。編輯器每一列加上 `aria-label`（選項原本的名稱），讓測試和螢幕閱讀器能分辨各列。
