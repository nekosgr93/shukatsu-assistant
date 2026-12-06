# 應募一覽實作計畫（第二段）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **每完成一個 step 就把它打勾；實作和計畫不同時，同一個 commit 裡更新計畫。**

**Goal:** 完成 phase_1.md 第 3 節（應募管理列表）、第 4 節（狀態統計），以及 workspace 設定裡的進捗選項編輯。

**Architecture:** server component 用 `withUser` 一次讀出 workspace 的應募、進捗選項、儲存的檢視與使用者時區，交給 client 元件（TanStack Table）。篩選、排序、搜尋、統計都在瀏覽器端計算；每次編輯呼叫 server action，在 `withUser` 交易裡套用商業規則，畫面先樂觀更新。

**Tech Stack:** Next.js 16.5、React 19.3、`@tanstack/react-table`、Drizzle（第一段完成的 `withUser`）、zod 4、Tailwind 4。

**Spec:** `docs/superpowers/specs/2026-12-06-direct-db-and-applications-design.md`（第 4、6 節）與 `phase_1.md` 第 3、4 節。**前置條件：`docs/superpowers/plans/2026-12-06-direct-postgres.md` 已完成。**

## Global Constraints

- 現階段不寫自動化測試；「確認」用 tsc、lint、build，加上 scratchpad 一次性腳本或瀏覽器操作。
- 所有資料存取都經過 `withUser`；所有寫入的 action 先 `getOwnedWorkspace` 再 `ensureWritable`。
- 商業規則（stage 計算、變更紀錄、応募日自動填入、選項改派）只寫在 TS，不寫在 SQL；DB 只放 RLS、grant、外鍵、check、`updated_at` trigger。
- 到達階段：0 未応募、1 応募済、2 面接、3 最終面接、4 内定；`status_options.stage` 為 null 代表「沿用前一個」。
- 日期顯示格式 `2026/09/12`，依使用者時區（`profiles.timezone`）。
- 畫面文字集中在 `src/messages/ja.ts`；維持現有淺色主題。
- 資料量：一個 workspace 數百筆以內，一次全部載入。

## Review Focus

1. **求人 URL 填 `javascript:alert(1)`**：存檔時拒絕（只接受 http/https），畫面也只在 http/https 時才渲染成連結。→ Task 2 Step 4、Task 4 Step 5
2. **列表開著時，進捗選項在另一個分頁被刪掉**，再用舊選項改進捗：action 回傳「選項不存在」的錯誤並還原畫面，不能 500，也不能寫進別的 workspace 的選項。→ Task 2 Step 4
3. **封存的 workspace**：列表、側欄、選項編輯都沒有可編輯的控制項；直接呼叫 action 一律回傳 `archivedReadOnly`。→ Task 2 Step 4、Task 4 Step 5
4. **連續快速編輯同一格**（例如進捗連改兩次）：最後畫面與 DB 一致，變更紀錄兩筆；中間一次失敗時只還原那一次。→ Task 4 Step 5
5. **儲存的檢視引用了已刪除的選項 id 或欄位**：載入時忽略不認得的值，不能讓頁面壞掉。→ Task 5 Step 4

---

## 檔案結構

```
supabase/migrations/20261208000001_applications.sql   # applications、status_changes、saved_views
src/lib/applications/constants.ts    # 階段、順位、欄位 id、長度上限
src/lib/applications/schemas.ts      # zod：欄位 patch、新增、ViewState
src/lib/applications/rules.ts        # applyStatusChange（交易內共用的商業規則）
src/lib/applications/queries.ts      # loadApplicationsPage、getApplicationHistory
src/lib/applications/actions.ts      # 應募的 server actions
src/lib/applications/view-actions.ts # saveView
src/lib/status-options/actions.ts    # 進捗選項的 server actions
src/app/(app)/workspaces/[workspaceId]/applications/
  page.tsx                  # 讀資料、交給 client
  applications-view.tsx     # client：整個畫面的 state（資料、檢視、選取）
  stats-cards.tsx
  toolbar.tsx               # 搜尋、Filter、Reset、Save、欄位設定
  applications-table.tsx    # TanStack Table、行內編輯
  cells.tsx                 # 各類型的儲存格編輯器、標籤
  batch-bar.tsx
  detail-panel.tsx
src/app/(app)/workspaces/[workspaceId]/settings/status-options-editor.tsx
src/components/badge.tsx            # 帶圓點的彩色膠囊標籤
```

---

### Task 1: 資料表與 RLS

**Files:**
- Create: `supabase/migrations/20261208000001_applications.sql`
- Modify: `src/lib/db/schema.ts`（手動加欄位，`pnpm db:check` 比對）

**Interfaces:**
- Produces（Drizzle 名稱）：`applications`、`statusChanges`、`savedViews`

- [x] **Step 1: 寫 migration**

- `status_options` 加 `unique (workspace_id, id)`（給複合外鍵用）。
- `applications`：

| 欄位 | 定義 |
|---|---|
| id | uuid pk default gen_random_uuid() |
| workspace_id | uuid not null → workspaces on delete cascade |
| company | text not null check (length(btrim(company)) between 1 and 200) |
| job_title、industry、location、salary、channel | text not null default ''（上限見 constants.ts，DB 用 check 同步） |
| job_url | text not null default '' check (job_url = '' or job_url ~ '^https?://') |
| priority | text not null default 'normal' check (priority in ('high','normal','low')) |
| status_option_id | uuid not null |
| stage | smallint not null check (stage between 0 and 4) |
| memo | text not null default '' |
| applied_on | date |
| source_type | text not null default 'manual' check (source_type in ('manual','url','pdf','csv')) |
| posting_text | text not null default '' |
| created_at、updated_at | timestamptz not null default now() |

  外鍵 `(workspace_id, status_option_id) references status_options (workspace_id, id) on delete restrict`；index `(workspace_id)`。
- `updated_at` trigger：before update 設 `new.updated_at = now()`（面試的部分等面試資料表建好再加）。
- `status_changes`：id、application_id → applications on delete cascade、from_label text（可空）、to_label text not null、changed_at timestamptz not null default now()；index `(application_id, changed_at desc)`。
- `saved_views`：workspace_id uuid pk → workspaces on delete cascade、filters jsonb not null default '{}'、sort jsonb not null default '[]'、columns jsonb not null default '{}'、updated_at timestamptz not null default now()。
- RLS 與 grant（照 `20261205000002_workspaces.sql` 的寫法，先 `revoke all ... from anon, authenticated`）：
  - `applications`：select 用 `is_workspace_owner(workspace_id)`；insert／update／delete 用 `is_workspace_writable(workspace_id)`。grant select、insert、delete，update 只給 workspace_id、id、created_at、updated_at 以外的欄位。
  - `status_changes`：select／insert 條件為 `exists (select 1 from applications a where a.id = application_id and is_workspace_owner(a.workspace_id))`（insert 用 writable）。只 grant select、insert（紀錄不能改、不能單獨刪）。
  - `saved_views`：select 用 owner；insert／update 用 writable。grant select、insert、update。

- [x] **Step 2: 套用並更新 schema**

Run: `pnpm exec supabase db reset && pnpm db:check`
Expected: 沒有錯誤；`schema.ts matches DB (6 tables)`。（第一段把 `drizzle-kit pull` 換成手寫 schema＋`db:check`。）

- [x] **Step 3: 確認 DB 層保護**（scratchpad 腳本，以兩個帳號的 claims 在交易裡操作）

- A 的應募指定 B 的 workspace 的選項 → 外鍵錯誤。
- 封存後 insert 應募 → RLS 擋下（0 筆或錯誤）。
- 刪除正在使用的選項 → 外鍵 restrict 擋下。
- `job_url = 'javascript:alert(1)'` → check 擋下。
- update `status_changes` → permission denied。

結果：以上全部通過，另外確認了 `updated_at` 會更新、B 看不到 A 的應募、不能改 `workspace_id`、B 不能替 A 的應募寫紀錄、封存後 update 0 筆、封存後不能存檢視（共 14 項）。

實作補充：`job_url`、`posting_text`（上限 100000 字）和各文字欄位的長度上限也用 check 寫進 DB；update 的欄位權限不含 `source_type`、`posting_text`（只在新增時寫入）。

- [x] **Step 4: Commit**

```bash
git add -A
git commit -m "feat(db): applications, status_changes, saved_views with RLS"
```

---

### Task 2: 商業規則與 server actions

**Files:**
- Create: `src/lib/applications/{constants,schemas,types,rules,queries,actions}.ts`
- Modify: `src/messages/ja.ts`

**Interfaces:**
- Consumes: `withUser`、`DbTx`、`pgErrorOf`（第一段）、`getOwnedWorkspace`、`ensureWritable`、`getProfile`、`todayIn`、`ActionResult`
- Produces:
  - `constants.ts`：
    - `STAGES = [{ value: 0, label: '未応募' }, { value: 1, label: '応募済' }, { value: 2, label: '面接' }, { value: 3, label: '最終面接' }, { value: 4, label: '内定' }]`
    - `PRIORITIES = [{ value: 'high', label: '高', color: 'red' }, { value: 'normal', label: '普通', color: 'blue' }, { value: 'low', label: '低', color: 'gray' }]`
    - `type ColumnId = 'company' | 'jobTitle' | 'industry' | 'priority' | 'status' | 'updatedAt' | 'memo' | 'jobUrl' | 'appliedOn' | 'location' | 'salary' | 'channel'`
    - `DEFAULT_HIDDEN_COLUMNS: ColumnId[] = ['jobUrl', 'appliedOn', 'location', 'salary', 'channel']`
    - `TEXT_LIMITS`：company 200、jobTitle 200、industry 100、location 200、salary 100、channel 100、jobUrl 2000、memo 5000
  - `type ApplicationRow = { id; company; jobTitle; industry; priority: Priority; statusOptionId; stage: number; memo; jobUrl; appliedOn: string | null; location; salary; channel; updatedAt: string; sourceType }`（日期為 ISO 字串，方便傳給 client）
  - `type StatusOption = { id; label; stage: number | null; color; sortOrder }`
  - `type ApplicationPatch`：`ApplicationRow` 中可編輯欄位的 partial（不含 `statusOptionId`、`stage`、`updatedAt`）
  - `applyStatusChange(tx: DbTx, app: { id; statusOptionId; stage; appliedOn }, next: StatusOption, today: string, fromLabel?: string): Promise<{ stage: number; appliedOn: string | null }>`（`rules.ts`；`fromLabel` 可由呼叫端先查好，批次時省去逐筆查詢）：
    - 改成同一個選項時什麼都不做（不寫紀錄、不更新）
    - 新 stage = `next.stage ?? app.stage`
    - `next.id !== app.statusOptionId` 時寫一筆 `status_changes`（舊選項的 label → 新選項的 label）
    - `app.appliedOn` 為 null 且新 stage ≥ 1 → `appliedOn = today`
    - update 應募的 `status_option_id`、`stage`、`applied_on`
  - `loadApplicationsPage(workspaceId): Promise<{ workspace; applications: ApplicationRow[]; options: StatusOption[]; view: ViewState | null; timezone: string }>`
  - `getApplicationHistory(workspaceId, applicationId): Promise<StatusChange[]>`（新的在前，server-only）；client 用的 server action 是 `fetchStatusHistory(workspaceId, applicationId)`
  - `ApplicationRow`、`StatusOption`、`StatusChange` 型別放在 `types.ts`（client 也能 import）
  - `viewStateSchema`、`parseViewState`、`DEFAULT_VIEW`、`ViewState` 在這個 task 就放進 `schemas.ts`（`loadApplicationsPage` 需要），Task 5 只做畫面與 `saveView`
  - server actions（皆回傳 `ActionResult & { row?: ApplicationRow }`）：
    - `createApplication(workspaceId, input: { company: string }): …`
    - `updateApplication(workspaceId, applicationId, patch: ApplicationPatch): …`
    - `changeStatus(workspaceId, applicationIds: string[], statusOptionId): ActionResult & { rows?: ApplicationRow[] }`（單筆與批次共用）
    - `setPriority(workspaceId, applicationIds: string[], priority): ActionResult & { rows?: ApplicationRow[] }`
    - `deleteApplications(workspaceId, applicationIds: string[]): ActionResult`

- [x] **Step 1: constants、schemas**

`schemas.ts`：`applicationPatchSchema`（每個欄位 trim、長度上限照 `TEXT_LIMITS`；`company` trim 後至少 1 字；`jobUrl` 為空字串或 `new URL()` 解析成功且 protocol 為 `http:`／`https:`；`appliedOn` 為 `z.iso.date()` 或 null；`priority` 為三者之一）。`ids` 陣列：1–500 個 uuid。

- [x] **Step 2: `rules.ts`、`queries.ts`**

`loadApplicationsPage` 在一個 `withUser` 裡查四樣東西；選項依 `sort_order` 排序；應募依 `created_at` 排序（畫面排序由 client 決定）。

- [x] **Step 3: `actions.ts`**

每個 action：`withUser` → `getOwnedWorkspace(workspaceId)` → `ensureWritable` → 驗證輸入 → 查出的應募必須屬於這個 workspace（`where workspace_id = ? and id in (?)`，筆數不符就回傳 `ja.applications.notFound`）。
- `createApplication`：進捗用 `sort_order` 最小的選項；stage = 該選項 stage ?? 0；`applied_on` 在 stage ≥ 1 時填今天（使用者時區）。不寫變更紀錄。
- `changeStatus`：選項必須屬於這個 workspace，否則回傳 `ja.applications.optionNotFound`；每筆應募呼叫 `applyStatusChange`。
- 成功後 `revalidatePath('/workspaces/' + workspaceId, 'layout')`。

- [x] **Step 4: 確認**（scratchpad 腳本直接呼叫 `rules`／以 claims 在交易裡操作，或透過頁面）

- 書類審査中 → 一次面接：stage 2，紀錄一筆，applied_on 填今天。
- 二次面接 → 選考辞退：stage 維持 2，紀錄一筆。
- 改成同一個選項：不寫紀錄。
- 已有 applied_on 時不被覆蓋。
- 用已刪除或別的 workspace 的選項 id → `optionNotFound`。
- 封存的 workspace 呼叫任一 action → `archivedReadOnly`。
- `jobUrl: 'javascript:alert(1)'` → 驗證錯誤。
- `pnpm exec tsc --noEmit && pnpm lint` 沒有錯誤。

結果：用 `Next-Action` header 直接呼叫真正的 server action，23 項全部通過（另含批次改順位與進捗、刪除含別人的應募時整批不刪、歷史新的在前、未知欄位被拒）。

- [x] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(applications): status rules and server actions"
```

---

### Task 3: workspace 設定的進捗選項編輯

**Files:**
- Create: `src/lib/status-options/{actions,queries}.ts`、`src/app/(app)/workspaces/[workspaceId]/settings/status-options-editor.tsx`、`src/components/badge.tsx`
- Modify: `src/app/(app)/workspaces/[workspaceId]/settings/page.tsx`、`src/messages/ja.ts`

**Interfaces:**
- Consumes: `applyStatusChange`、`StatusOption`、`STAGES`（Task 2）
- Produces:
  - `<Badge color={string}>{label}</Badge>`：帶圓點的膠囊標籤；color 是 Tailwind 色名（gray、blue、red、purple、orange、green、yellow、pink），對照表寫在元件裡。
  - `STATUS_COLORS: string[]`（可選的顏色）
  - server actions（回傳 `ActionResult`）：`createStatusOption(workspaceId, input: { label; stage: number | null; color })`、`updateStatusOption(workspaceId, optionId, input)`、`moveStatusOption(workspaceId, optionId, direction: 'up' | 'down')`、`deleteStatusOption(workspaceId, optionId, reassignToId: string | null)`
  - `listStatusOptionsWithCounts(workspaceId): Promise<{ options: StatusOption[]; counts: Record<string, number> }>`（`status-options/queries.ts`，選項與使用筆數一次查）

- [x] **Step 1: actions**

- label trim 後 1–50 字；同 workspace 內不可重複（unique 違反時回傳 `ja.statusOptions.duplicateLabel`）。
- 新增的 sort_order = 目前最大值 + 10。
- `moveStatusOption`：和相鄰選項交換 sort_order。
- 改到達階段**不重算**已在使用的應募（設計文件第 6 節）。
- `deleteStatusOption`：只剩一個選項時拒絕；有應募在用而 `reassignToId` 為 null 或等於自己 → 拒絕；否則同一交易裡對每筆應募呼叫 `applyStatusChange` 再刪除。

- [x] **Step 2: 編輯畫面**

在 workspace 設定頁（資訊表單與封存區塊之間）加「進捗の選択肢」區塊：每列顯示 Badge 預覽、名稱、到達階段下拉（含「前の段階を引き継ぐ」）、顏色、使用中筆數、上移／下移、刪除。到達階段下拉旁的小字：「変更は、これからこの進捗に変更する応募にのみ反映されます」。刪除使用中的選項時展開改派目標的下拉選單。封存時整區唯讀。

- [ ] **Step 3: 確認**

瀏覽器：新增、改名、改顏色、排序、刪除未使用的選項、刪除使用中的選項並改派（改派的應募 stage 正確、各有一筆紀錄）、名稱重複的錯誤訊息、只剩一個時無法刪除。`pnpm exec tsc --noEmit && pnpm lint`。

狀態：tsc、lint 通過；上面每一項都已用腳本直接呼叫 server action 確認（17 項，另含改到達階段不重算、封存時被拒、封存頁沒有新增按鈕）。**瀏覽器實際點擊還沒做**（這個環境沒有可操作的瀏覽器）。

- [x] **Step 4: Commit**

```bash
git add -A
git commit -m "feat(settings): edit status options with reassignment on delete"
```

---

### Task 4: 列表、行內編輯、新增

**Files:**
- Create: `applications/{applications-view,applications-table,cells}.tsx`
- Modify: `applications/page.tsx`、`src/messages/ja.ts`、`package.json`

**Interfaces:**
- Consumes: `loadApplicationsPage`、actions（Task 2）、`Badge`（Task 3）
- Produces:
  - `ApplicationsView` 管理 `rows: ApplicationRow[]`、`viewState: ViewState`、`selectedIds: Set<string>`；提供 `applyRows(rows)`（以 server 回傳的資料取代對應的列）給後續 task。
  - `formatDate(iso: string, timeZone: string): string` → `2026/09/12`（`src/lib/applications/format.ts`，可吃 Postgres 的 `2026-12-06 07:58:59+00` 格式；另有 `formatDay`、`formatDateTime`、`toLocalDate`）
  - 實際裝到的是 TanStack Table **v9**（API 與 v8 不同：`useTable` + `tableFeatures`）。

- [x] **Step 1: 安裝 TanStack Table**

```bash
pnpm add @tanstack/react-table
```

- [x] **Step 2: page 與表格**

`page.tsx` 呼叫 `loadApplicationsPage`，把資料交給 `ApplicationsView`。欄位依 `ColumnId` 順序；`DEFAULT_HIDDEN_COLUMNS` 預設隱藏；文字換行、列高依內容；欄寬可拖曳調整（TanStack 的 column sizing）。

- [x] **Step 3: 儲存格**

- 会社：📄 圖示＋粗體文字，點擊開側欄（Task 7 才接上，這裡先放 `?app=<id>` 連結）。
- 職種：`jobUrl` 是 http/https 時渲染成 `<a target="_blank" rel="noopener noreferrer">`，否則一般文字。
- 文字欄位：點擊變成輸入框，Enter／失焦存檔，Esc 取消；メモ用 textarea。
- 順位、進捗：Badge；點擊開下拉選單。
- 更新日：唯讀，`formatDate(updatedAt, timezone)`。
- 樂觀更新：先改畫面，呼叫 action；成功用回傳的 row 取代（拿到新的 `updatedAt`），失敗還原並顯示錯誤。同一格連續編輯時，以最後一次的結果為準。
- 封存的 workspace：所有儲存格唯讀，不顯示「＋ 新規」。

- [x] **Step 4: 新增**

列表最下方「＋ 新規」：插入一列、會社欄進入編輯；輸入後 Enter 呼叫 `createApplication`；空白就取消。

實作差異：不是在表格裡插一列假資料，而是表格底部出現会社名輸入框；Enter 建立後輸入框保留，可連續新增。

- [ ] **Step 5: 確認**

瀏覽器：各欄位編輯後重新整理仍保留；進捗連改兩次，畫面與紀錄一致；停掉 Supabase 後編輯會還原並顯示錯誤；`jobUrl` 填 `javascript:alert(1)` 被拒絕；封存的 workspace 沒有任何可編輯的控制項。`pnpm build && pnpm exec tsc --noEmit && pnpm lint`。

狀態：build、tsc、lint 通過；新增、各欄位更新、`javascript:` 被拒、進捗連改兩次（列與紀錄一致）、頁面渲染（連結、Badge、預設隱藏欄）、封存頁沒有任何可編輯控制項，都已用腳本確認（10 項）。**瀏覽器實際操作（含停掉 Supabase 後的還原、同一格連續編輯以最後一次為準）還沒做。**

- [x] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(applications): table with inline editing"
```

---

### Task 5: 統計卡片、篩選、排序、搜尋、儲存檢視

**Files:**
- Create: `applications/{stats-cards,toolbar}.tsx`、`src/lib/applications/view-actions.ts`、`src/lib/applications/view.ts`（`computeStats`、`filterRows`、`viewKey` 等純函式）
- Modify: `src/lib/applications/schemas.ts`、`applications-view.tsx`、`applications-table.tsx`、`src/messages/ja.ts`

**Interfaces:**
- Produces:
  - `ViewState`（`schemas.ts`，zod schema `viewStateSchema`）：

```ts
type ViewState = {
  filters: {
    statusOptionIds?: string[];
    priorities?: Priority[];
    industries?: string[];
    updatedFrom?: string; // YYYY-MM-DD，含當天
    updatedTo?: string;
    minStage?: 1 | 2 | 3 | 4; // 統計卡片
  };
  sort: { id: ColumnId; desc: boolean }[];
  columns: { hidden: ColumnId[]; widths: Partial<Record<ColumnId, number>> };
};
```

  - `parseViewState(raw: unknown, options: StatusOption[]): ViewState`：不合法就回傳預設值；移除不存在的選項 id 和欄位 id。
  - `saveView(workspaceId, view: ViewState): Promise<ActionResult>`（upsert `saved_views`；封存時拒絕）
  - `computeStats(rows): { total; interview; final; offer }`（stage ≥1、≥2、≥3、=4）
  - 實作差異：`ViewState`／`parseViewState` 在 Task 2 已做好，這裡沒有改 `schemas.ts`；`parseViewState` 的第二個參數是選項 id 陣列。

- [x] **Step 1: 統計卡片**

4 張卡片：総応募数、面接獲得数、最終面接数、内定数。後三張下方小字顯示佔総応募数的百分比（四捨五入到整數）；総応募数為 0 時顯示「—」。數字永遠是整個 workspace（不受篩選影響）。點卡片設定 `filters.minStage`（総応募数 = 1），標籤文字「応募済以上」「面接以上」「最終面接以上」「内定」。

- [x] **Step 2: 篩選與搜尋**

「＋ Filter」選欄位（進捗、順位、業界、更新日）後再選值；同欄位多值為 OR，不同欄位為 AND；啟用中的條件顯示成可移除的標籤，例如「進捗: 未応募, 書類審査不合格」。業界的候選值取自現有資料的不重複值。搜尋框比對会社、職種、メモ（不分大小寫，含部分比對），不存進檢視。

- [x] **Step 3: 排序、欄位設定、Save／Reset**

點欄位標題切換 升冪 → 降冪 → 無；進捗依選項的 `sort_order` 排序，順位依 高 > 普通 > 低。「⚙」列出所有欄位的顯示開關。Save 呼叫 `saveView`；Reset 回到上次儲存的檢視（沒有就回到預設）。有未儲存的變更時 Save 按鈕才可按。封存的 workspace 不顯示 Save。

- [ ] **Step 4: 確認**

瀏覽器：phase_1.md 第 12 節的統計情境（「面接不合格」算進面試獲得數；「二次面接 → 選考辞退」仍算面試獲得數）；篩選組合、排序、搜尋；Save 後重新整理仍保留、Reset 可清除；用腳本把 `saved_views.filters` 改成含不存在的選項 id 和亂寫的 JSON，頁面仍能打開並回到可用狀態。`pnpm build && pnpm exec tsc --noEmit && pnpm lint`。

狀態：build、tsc、lint 通過。統計情境（面接不合格、二次面接→選考辞退、CSV 寫入的面接不合格、未応募不算）、篩選組合、搜尋、更新日區間、Save（新增與覆寫）、重新整理後套用、壞掉的 saved_views 仍能打開、封存時拒絕且不顯示 Save，都已用腳本確認（15 項）。**瀏覽器實際點擊（Filter 面板、排序切換、⚙、Reset）還沒做。**

其他決定：会社欄不能隱藏；統計卡片的篩選以「段階: 面接以上」標籤顯示，可單獨移除；再點同一張卡片會取消。

- [x] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(applications): stats cards, filters, sorting, saved view"
```

---

### Task 6: 批次操作

**Files:**
- Create: `applications/batch-bar.tsx`
- Modify: `applications-table.tsx`、`applications-view.tsx`、`src/messages/ja.ts`

- [x] **Step 1: 勾選與工具列**

每列與標題列有勾選框（標題列勾選＝目前篩選結果全部）。有勾選時表格上方出現工具列：「N 件選択中」、進捗變更、順位變更、削除、選択解除。刪除前用確認對話框（「N 件の応募を削除します。元に戻せません。」）。呼叫 `changeStatus`／`setPriority`／`deleteApplications`，成功後用回傳的 rows 更新畫面。封存時不顯示勾選框。

- [ ] **Step 2: 確認**

瀏覽器：批次改進捗後每筆都有一筆紀錄、stage 正確；批次刪除後重新整理仍不存在。`pnpm exec tsc --noEmit && pnpm lint`。

狀態：tsc、lint 通過；批次改進捗（每筆一筆紀錄、沿用階段正確）、批次改順位、批次刪除（含紀錄）與重新整理、混入他人 id 時整批拒絕、封存時沒有勾選框且被拒，都已用腳本確認（10 項）。**瀏覽器實際勾選操作還沒做。**

實作差異：批次操作的對象是「勾選中且目前篩選結果看得到的列」，被篩選掉的列即使先前勾過也不會被操作。

- [x] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(applications): batch status, priority and delete"
```

---

### Task 7: 詳細側欄

**Files:**
- Create: `applications/detail-panel.tsx`
- Modify: `applications-view.tsx`、`cells.tsx`、`src/messages/ja.ts`

**Interfaces:**
- Consumes: `getApplicationHistory`、`updateApplication`、`changeStatus`、`deleteApplications`（Task 2）

- [x] **Step 1: 側欄**

網址 `?app=<id>` 時從右側滑出（用 `useSearchParams` 與 `router.replace` 開關，不重新載入頁面）；id 不存在時不開側欄並移除參數。內容：全部欄位（可編輯，共用 `cells.tsx` 的編輯器）、進捗變更紀錄（新的在上，「書類審査中 → 一次面接　2026/09/12 14:03」，`from_label` 為空時只顯示 to）、求人原文（唯讀，空的就不顯示）、刪除按鈕（確認後關閉側欄）。Esc 或點側欄外關閉。

- [ ] **Step 2: 確認**

瀏覽器：直接打開帶 `?app=` 的網址會開側欄；側欄裡改進捗後紀錄立即出現、列表同步；刪除後側欄關閉、列表移除。`pnpm build && pnpm exec tsc --noEmit && pnpm lint`。

狀態：build、tsc、lint 通過；直接打開 `?app=` 會渲染側欄（欄位、求人原文、紀錄區）、不存在的 id 不開、紀錄新的在上、讀不到別人的紀錄、封存時唯讀但可看紀錄、刪除後不再出現，都已用腳本確認（8 項）。**瀏覽器實際操作（滑出、Esc／點外面關閉、側欄改進捗後紀錄即時更新）還沒做。**

實作差異：開關側欄用 `window.history.replaceState`（Next 會同步到 `useSearchParams`），不用 `router.replace`，避免重新向 server 取整頁資料；沒有滑入動畫。

- [x] **Step 3: 更新 phase_1.md 與 Commit**

phase_1.md 第 12 節中，這份計畫涵蓋且已在瀏覽器確認過的完成標準打勾（列表欄位與行內編輯、篩選排序搜尋與 Save/Reset、進捗選項編輯、4 個統計數字）。

狀態：**phase_1.md 尚未打勾**——這些項目目前只用腳本確認，還沒在瀏覽器確認。

```bash
git add -A
git commit -m "feat(applications): detail panel with status history"
```
