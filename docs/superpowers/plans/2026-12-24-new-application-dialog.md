# 新增應募 popup 實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 新增應募改成在工具列打開 popup，一次填好会社和詳細資料；CSV 匯入不再寫變更紀錄。

**Architecture:** `createApplication` 擴充成接受全部可編輯欄位與進捗，在一筆 `withUser` 交易裡 insert，不寫 `status_changes`。新的 `NewApplicationDialog`（受控表單，按「追加」才送出）由工具列的「＋ 新規」打開，成功後交給 `ApplicationsView` 的 `applyRows` 與 `setNotice`。移除表格底部的 `NewRow`。

**Tech Stack:** Next.js（App Router、server actions）、Drizzle、zod、Vitest + Testing Library。

**Spec:** `docs/superpowers/specs/2026-12-24-new-application-dialog-design.md`（Issue #25）

## Global Constraints

- 新增應募與 CSV 匯入都**不寫** `status_changes`；既有紀錄不刪，不做 migration。
- 進捗預設為 `sort_order` 最小的選項；stage = 選項的 stage，null 則為 0。
- 応募日：有填用填的；沒填且 stage ≥ 1 填使用者時區今天；否則 null。
- 別 workspace 的進捗／応募経路由複合外鍵擋下，回傳 `ja.applications.optionNotFound`。
- 封存的 workspace 不顯示「＋ 新規」，server 拒絕。
- 畫面文案放在 `src/messages/ja.ts`，日文。
- 舊的 spec／plan、`phase_1.md` 不修改。

## Review Focus

- server 回傳錯誤（例如進捗剛被刪）：popup 不關、顯示錯誤、已填內容保留 → Task 3 測試。
- 送出中重複點「追加」：只送一次 → Task 3 測試（按鈕 disabled）。
- 選「選考辞退」（stage null）新增：stage 為 0，応募日為 null → Task 1 測試。
- 有填応募日又選 stage ≥ 1 的進捗：保留填的日期，不被今天覆蓋 → Task 1 測試。
- 新的列被目前篩選擋住：notice 說明不在顯示中 → Task 4 手動確認。

---

### Task 1: `createApplication` 接受完整欄位與進捗

**Files:**
- Modify: `src/lib/applications/schemas.ts`（`createApplicationSchema`）
- Modify: `src/lib/applications/actions.ts:50-85`
- Test: `tests/db/applications.test.ts`（`describe('createApplication')`）

**Interfaces:**
- Produces:
  - `export type CreateApplicationInput = z.input<typeof createApplicationSchema>`（schemas.ts）：`company` 必填，`applicationPatchSchema` 其餘欄位與 `statusOptionId?: string` 皆選填。
  - `createApplication(workspaceId: string, input: CreateApplicationInput): Promise<RowResult>`

- [x] **Step 1: 寫失敗的測試**（加在現有兩個測試之後）

```ts
it('creates with every field and the chosen status, without history', async () => {
  const res = await createApplication(ws.id, {
    company: 'B社', jobTitle: 'エンジニア', industry: 'SaaS', priority: 'high', memo: 'm',
    jobUrl: 'https://example.com/job', location: '東京', salary: '800万',
    sourceOptionId: ws.sources['自己応募'], statusOptionId: ws.options['一次面接'],
  });
  expect(res).toMatchObject({ ok: true, row: {
    company: 'B社', jobTitle: 'エンジニア', priority: 'high', sourceOptionId: ws.sources['自己応募'],
    statusOptionId: ws.options['一次面接'], stage: 2, appliedOn: today,
  } });
  expect(await history(res.row!.id)).toEqual([]);
});

it('keeps a given appliedOn even when stage >= 1', async () => {
  const res = await createApplication(ws.id, { company: 'C社', statusOptionId: ws.options['応募完了'], appliedOn: '2026-11-01' });
  expect(res.row).toMatchObject({ stage: 1, appliedOn: '2026-11-01' });
});

it('uses stage 0 and no appliedOn for a status with null stage', async () => {
  const res = await createApplication(ws.id, { company: 'D社', statusOptionId: ws.options['選考辞退'] });
  expect(res.row).toMatchObject({ statusOptionId: ws.options['選考辞退'], stage: 0, appliedOn: null });
});

it('rejects a status or source of another workspace and invalid fields', async () => {
  const other = await makeWorkspace(U, '別');
  await expect(createApplication(ws.id, { company: 'E社', statusOptionId: other.options['内定'] }))
    .resolves.toEqual({ ok: false, error: t.optionNotFound });
  await expect(createApplication(ws.id, { company: 'E社', sourceOptionId: other.sources['自己応募'] }))
    .resolves.toEqual({ ok: false, error: t.optionNotFound });
  await expect(createApplication(ws.id, { company: 'E社', jobUrl: 'javascript:alert(1)' }))
    .resolves.toMatchObject({ ok: false, error: t.invalidUrl });
  const [{ n }] = await admin`select count(*)::int as n from applications where workspace_id = ${ws.id}`;
  expect(n).toBe(0);
});
```

另外在封存 workspace 的測試（`rejects every write…`，約第 175 行）不用改，現有的 `{ company: 'X' }` 仍然合法。

- [x] **Step 2: 執行，確認失敗**

Run: `pnpm vitest run tests/db/applications.test.ts`
Expected: 新的 4 個測試 FAIL（型別或結果不符），舊的仍 PASS。

- [x] **Step 3: 實作**

- `createApplicationSchema = applicationPatchSchema.omit({ company: true }).extend({ company: <同 patch 的 company 規則>, statusOptionId: z.uuid().optional() })`。`applicationPatchSchema` 是 `.partial().strict()`，所以其餘欄位自然是選填且拒絕多餘的 key。
- action：有 `statusOptionId` 時 `select ... where workspace_id = ws.id and id = statusOptionId`，查不到就 `throw new ActionError(ja.applications.optionNotFound)`；沒有就沿用現有「sort_order 最小」的查詢。`appliedOn: parsed.data.appliedOn ?? (stage >= 1 ? today : null)`。其餘欄位直接展開進 `values`。不寫 `status_changes`。更新函式上方的註解。
- 別 workspace 的 `sourceOptionId` 交給複合外鍵（23503 → `optionNotFound`，`toError` 已處理）。

- [x] **Step 4: 執行，確認通過**

Run: `pnpm vitest run tests/db/applications.test.ts`
Expected: 全部 PASS。

- [x] **Step 5: Commit**

```bash
git add src/lib/applications/schemas.ts src/lib/applications/actions.ts tests/db/applications.test.ts
git commit -m "feat: createApplication 一次接受全部欄位與進捗 (#25)"
```

---

### Task 2: CSV 匯入不再寫變更紀錄

**Files:**
- Modify: `src/lib/csv-import/actions.ts:115-117`
- Test: `tests/db/csv-import.test.ts:50-79`

- [x] **Step 1: 改測試**：測試名改為 `'inserts rows and new options without history records'`，把第 72–78 行的期望改成

```ts
const [h] = await admin`select count(*)::int as n from status_changes where application_id in ${admin(res.rows!.map((r) => r.id))}`;
expect(h.n).toBe(0);
```

（第 202 行的 rollback 測試檢查的是 0 筆，不用改。）

- [x] **Step 2: 執行，確認失敗**

Run: `pnpm vitest run tests/db/csv-import.test.ts`
Expected: 上述測試 FAIL（`expected 2 to be 0`）。

- [x] **Step 3: 實作**：刪除 insert `statusChanges` 的那段；`statusChanges` 與只為它存在的 `labelById` 若不再使用一併刪除。

- [x] **Step 4: 執行，確認通過**

Run: `pnpm vitest run tests/db/csv-import.test.ts`
Expected: 全部 PASS。

- [x] **Step 5: Commit**

```bash
git add src/lib/csv-import/actions.ts tests/db/csv-import.test.ts
git commit -m "feat: CSV 匯入直接套用進捗，不寫變更紀錄 (#25)"
```

---

### Task 3: `NewApplicationDialog` 元件

**Files:**
- Create: `src/app/(app)/workspaces/[workspaceId]/applications/new-application-dialog.tsx`
- Create: `src/app/(app)/workspaces/[workspaceId]/applications/new-application-dialog.test.tsx`
- Modify: `src/messages/ja.ts`（`applications` 底下新增 `newDialog`）

**Interfaces:**
- Consumes: `createApplication`、`CreateApplicationInput`（Task 1）；`BadgeSelect`、`SourceSelect`、`BadgeChoice`（`cells.tsx`，皆為受控元件）；`PRIORITIES`（constants）；`Field`、`Input`、`Textarea`、`Button`、`Notice`（`@/components/ui`）；`safeCall`。
- Produces:

```ts
export function NewApplicationDialog(props: {
  workspaceId: string;
  options: StatusOption[];          // 已依 sort_order 排序，第一個是預設
  sourceOptions: SourceOption[];
  onClose: () => void;
  onCreated: (row: ApplicationRow) => void;
}): JSX.Element
```

- 文案（`ja.applications.newDialog`）：`title: '応募を追加'`、`submit: '追加'`、`cancel: 'キャンセル'`。欄位標籤沿用 `ja.applications.columns`。

- [x] **Step 1: 寫失敗的測試**（`vi.mock('@/lib/applications/actions', () => ({ createApplication: vi.fn() }))`，寫法參考 `calendar/event-form.test.tsx`）

- `'submits every field in one call and reports the created row'`：填会社「A社」、職種、選進捗「応募完了」、順位「高」後按「追加」→ `createApplication` 被呼叫一次，參數為 `('w', expect.objectContaining({ company: 'A社', statusOptionId: <応募完了的 id>, priority: 'high' }))`；`onCreated` 收到回傳的 row。
- `'defaults the status to the first option'`：只填会社送出 → 參數的 `statusOptionId` 是 `options[0].id`。
- `'cannot submit without a company'`：会社空白時「追加」disabled（或送出後不呼叫 `createApplication`）。
- `'keeps the input and shows the error when the server rejects'`：mock 回傳 `{ ok: false, error: ja.applications.optionNotFound }` → 畫面顯示該訊息、`onCreated` 未被呼叫、会社欄仍是「A社」。
- `'disables submit while sending'`：mock 回傳一個未 resolve 的 Promise，點「追加」後按鈕 disabled，再點不會多呼叫一次。
- `'closes on cancel and Escape'`：キャンセル、Esc 都呼叫 `onClose`。

- [x] **Step 2: 執行，確認失敗**

Run: `pnpm vitest run "src/app/(app)/workspaces/[workspaceId]/applications/new-application-dialog.test.tsx"`
Expected: FAIL（模組不存在）。

- [x] **Step 3: 實作**

- 外觀照 `ImportDialog`（`fixed inset-0` 遮罩 + `role="dialog"` 置中框，`aria-label` 為 title）；送出中點遮罩、Esc 不關。
- 欄位順序：会社、職種、進捗、順位、業界、求人 URL、応募日（`type="date"`）、勤務地、年収、応募経路、メモ（Textarea）。会社 `maxLength` 與 `TEXT_LIMITS` 一致，`autoFocus`。
- 送出時空字串的文字欄位照樣送出（server 會 trim，空字串是合法值）；応募日空白送 `null` 或不送。
- 失敗時 `Notice tone="error"` 顯示在框內。

- [x] **Step 4: 執行，確認通過**

Run: `pnpm vitest run "src/app/(app)/workspaces/[workspaceId]/applications/new-application-dialog.test.tsx"`
Expected: 全部 PASS。

- [x] **Step 5: Commit**

```bash
git add "src/app/(app)/workspaces/[workspaceId]/applications/new-application-dialog.tsx" "src/app/(app)/workspaces/[workspaceId]/applications/new-application-dialog.test.tsx" src/messages/ja.ts
git commit -m "feat: 新增應募的 popup 表單 (#25)"
```

---

### Task 4: 接到工具列，移除表格底部的新增

**Files:**
- Modify: `src/app/(app)/workspaces/[workspaceId]/applications/toolbar.tsx`（props 加 `onAdd`，`readOnly` 時不顯示）
- Modify: `src/app/(app)/workspaces/[workspaceId]/applications/applications-view.tsx`（移除 `NewRow` 與 `footer`；加 `adding` 狀態與 dialog）
- Modify: `src/app/(app)/workspaces/[workspaceId]/applications/applications-table.tsx`（移除 `footer` prop）
- Modify: `src/messages/ja.ts`

**Interfaces:**
- Consumes: `NewApplicationDialog`（Task 3）。
- Produces: `Toolbar` 新 prop `onAdd: () => void`。

- [x] **Step 1: 實作**

- 工具列最右邊（「保存」之後）放主要按鈕「＋ 新規」（`t.addNew`），`!readOnly` 才顯示，點了 `onAdd`。
- `ApplicationsView`：`const [adding, setAdding] = useState(false)`；`adding && <NewApplicationDialog … onClose={() => setAdding(false)} onCreated={onCreated} />`。`onCreated(row)`：`setAdding(false)`、`applyRows([row])`、依 `filterRows([row], view.filters, search, timezone).length` 決定 `setNotice(t.added(row.company))` 或 `setNotice(t.addedHidden(row.company))`。
- `ja.ts`：新增 `added: (c: string) => \`${c} を追加しました。\``、`addedHidden: (c: string) => \`${c} を追加しました（現在の絞り込みでは表示されません）。\``；刪除不再使用的 `newCompanyPlaceholder`。
- 刪除 `NewRow` 元件與 `footer` prop 的定義和使用處。

- [x] **Step 2: 檢查型別與全部測試**

Run: `pnpm exec tsc --noEmit; pnpm lint; pnpm test`
Expected: 無型別錯誤、lint 通過、全部測試 PASS（db 測試需要 `docker compose up -d db`）。

- [ ] **Step 3: 在瀏覽器確認**（未做：登入只能用 Google，留給使用者手動測試）（自己起 dev server，確認完停掉）

- 工具列有「＋ 新規」，列表底部沒有。
- 填完整欄位新增 → popup 關閉、列出現、notice 顯示；詳細側欄的進捗紀錄為空。
- 先套「面接以上」篩選，再新增一筆「未応募」→ notice 帶「現在の絞り込みでは表示されません」。
- 封存的 workspace 不顯示「＋ 新規」。

- [x] **Step 4: Commit**

```bash
git add "src/app/(app)/workspaces/[workspaceId]/applications/" src/messages/ja.ts
git commit -m "feat: 新增應募移到工具列的 popup，移除列表底部的新規 (#25)"
```

---

## 實作時的調整

- **點遮罩不關閉 popup**（規格原本寫會關）：和行程表單一樣，避免誤點丟掉已填的內容。✕、キャンセル、Esc 可以關閉。
- **選單開著時按 Esc 只關選單**：進捗／順位／応募経路的選單也在 document 上聽 Esc，原本會連 popup 一起關掉、丟掉輸入。補了測試 `Escape closes an open menu first, not the dialog`。
- **錯誤訊息放在按鈕旁邊**（最終 review 的建議）：表單欄位多時會捲動，錯誤放在最上方時，捲到底部按「追加」的人看不到。測試 `keeps the input and shows the error when the server rejects` 檢查錯誤出現在最後一個欄位之後。
- **Task 4 Step 3 的瀏覽器確認沒有做**：登入只能用 Google，留給使用者手動測試（包含「新的列被篩選擋住時的 notice」）。
