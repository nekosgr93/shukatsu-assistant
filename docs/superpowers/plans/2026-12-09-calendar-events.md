# 行事曆（第 1 份：行程資料＋行事曆畫面）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 新增行程（面試＋エージェント面談）資料表，並在行事曆頁用月檢視、週檢視顯示；在行事曆上點空白處新增、點行程編輯或刪除；連結應募的面試儲存後，必要時詢問是否更新進捗。

**Architecture:** 新表 `events`（應募選填）。日期與時區計算、重疊排版、進捗建議都是 `src/lib/events/` 裡的純函式，有 unit 測試。server action 照 `src/lib/applications/actions.ts` 的寫法：`getOwnedWorkspace` → `ensureWritable` → zod → `withUser` 交易。行事曆畫面自己寫，不用行事曆套件；網址 `?view=&date=` 決定顯示範圍，由 server 讀取資料。

**Tech Stack:** Next.js 16 App Router、Drizzle、Supabase Postgres、zod、date-fns＋@date-fns/tz、Vitest。

**Spec:** `docs/superpowers/specs/2026-12-09-calendar-events-design.md`

## Global Constraints

- UI 文字（日文）全部放在 `src/messages/ja.ts`；程式註解用中文；LF 換行。
- 所有資料存取透過 `withUser`；supabase-js 只用在 Auth。
- 時間以 UTC 存（timestamptz），依 `profiles.timezone` 顯示和輸入；表單的時間一律當成使用者時區的時間，不是瀏覽器時區。
- 種類：`casual` カジュアル面談、`first` 一次面接、`second` 二次面接、`final` 最終面接、`other` その他、`agent` エージェント面談。
- 形式：`online` オンライン、`onsite` 対面、`phone` 電話，選填。
- 長度上限：counterpart 100、location 2000、note 5000。
- 一週從月曜開始；預設週檢視、今天；週檢視每格 30 分鐘、初始捲到 8:00；月檢視 6 週、每天最多 3 筆，其餘「他 N 件」。
- 封存的 workspace：只能看，不能新增、編輯、刪除。
- **不要執行 `supabase db reset`**（會清掉使用者手動測試的資料），套用 migration 用 `supabase migration up`。
- dev server：自己檢查時可以開，檢查完關掉；人工確認交給使用者。

## Review Focus

1. **時區邊界**：使用者時區是 `America/New_York` 時，週的範圍和夏令時間切換那天的時間轉換都要正確 → Task 2 的 DST 測試。
2. **跨午夜的行程**（例如 23:00–翌 1:00）：週檢視只畫在開始那天，下緣截在 24:00，不能畫出格子外；月檢視列在開始那天 → Task 3 的 `placeInDay` 測試。
3. **在別的 workspace 的應募上建立行程**（竄改 payload）：要拒絕 → Task 4 db 測試。
4. **已連結應募被刪除**：行程跟著消失，行事曆不會壞 → Task 4 db 測試。
5. **網址參數亂填**（`?view=year&date=abc`）：回到週檢視、今天，不會 500 → Task 2 的 `parseCalendarParams` 測試。

---

### Task 1: 資料表 `events`

**Files:**
- Create: `supabase/migrations/20261210000001_events.sql`
- Modify: `src/lib/db/schema.ts`（加 `events`）

**Interfaces:**
- Produces：Drizzle 的 `events` 表，欄位 `id, workspaceId, kind, applicationId, counterpart, startsAt, endsAt, format, location, note, createdAt, updatedAt`（時間用 `mode: 'string'`）。

- [x] **Step 1: 寫 migration**
  - `alter table applications add constraint applications_workspace_id_id_key unique (workspace_id, id)`。
  - `create table public.events`：
    - 欄位照 spec 的資料表。
    - check：`kind in (...)`、`format is null or format in (...)`、`ends_at > starts_at`、各欄長度上限。
    - `foreign key (workspace_id, application_id) references applications (workspace_id, id) on delete cascade`（application_id 為 null 時不檢查）。
    - `workspace_id` 也要有 `references workspaces (id) on delete cascade`。
  - 索引 `(workspace_id, starts_at)`。
  - `updated_at` trigger 用現有的 `public.set_updated_at()`。
  - RLS 四條 policy 照 applications 的寫法：select 用 `is_workspace_owner`，insert、update、delete 用 `is_workspace_writable`。
  - 權限：`revoke all … from anon, authenticated`；`grant select, insert, delete`；`grant update (kind, application_id, counterpart, starts_at, ends_at, format, location, note)`。
- [x] **Step 2: 更新 `schema.ts`**，加入 `events`（kind、format 用 `text(..., { enum })`）。
- [x] **Step 3: 套用並比對**：`supabase migration up`，接著 `pnpm db:check`。Expected：沒有差異。
- [x] **Step 4: Commit** `feat(events): add the events table`

### Task 2: 日期與時區函式

**Files:**
- Modify: `package.json`（`pnpm add date-fns @date-fns/tz`）
- Create: `src/lib/events/time.ts`、`src/lib/events/time.test.ts`

**Interfaces:**
- Produces（全部是純函式；`LocalDateTime` 是 `'YYYY-MM-DDTHH:mm'`，`LocalDate` 是 `'YYYY-MM-DD'`，UTC 一律是 ISO 字串）：
  - `type CalendarView = 'month' | 'week'`
  - `localToUtc(local: LocalDateTime, tz: string): string`
  - `utcToLocal(iso: string, tz: string): LocalDateTime`
  - `addMinutesLocal(local: LocalDateTime, minutes: number): LocalDateTime`：純日曆計算，不經過時區。
  - `weekDays(date: LocalDate): LocalDate[]`：包含 date 那週，月曜到日曜，共 7 天。
  - `monthGrid(date: LocalDate): LocalDate[]`：42 天，從當月 1 日那週的月曜開始。
  - `visibleRange(view: CalendarView, date: LocalDate, tz: string): { from: string; to: string }`：UTC，`[from, to)`。
  - `shiftDate(view: CalendarView, date: LocalDate, dir: -1 | 1): LocalDate`：週 ±7 天，月 ±1 個月（1/31 → 2/28）。
  - `parseCalendarParams(sp: { view?: string; date?: string }, today: LocalDate): { view: CalendarView; date: LocalDate }`

- [x] **Step 1: 寫失敗的測試**

```ts
expect(localToUtc('2026-12-09T10:00', 'Asia/Tokyo')).toBe('2026-12-09T01:00:00.000Z');
expect(utcToLocal('2026-12-09T01:00:00.000Z', 'Asia/Tokyo')).toBe('2026-12-09T10:00');
// 夏令時間開始日（2026-03-08，NY）
expect(localToUtc('2026-03-08T12:00', 'America/New_York')).toBe('2026-03-08T16:00:00.000Z');
expect(localToUtc('2026-03-07T12:00', 'America/New_York')).toBe('2026-03-07T17:00:00.000Z');
expect(addMinutesLocal('2026-12-31T23:30', 60)).toBe('2027-01-01T00:30');
expect(weekDays('2026-12-09')).toEqual(['2026-12-07', /* … */ '2026-12-13']);
expect(weekDays('2026-12-13')[0]).toBe('2026-12-07'); // 日曜屬於前面那週
expect(monthGrid('2026-12-15')).toHaveLength(42);
expect(monthGrid('2026-12-15')[0]).toBe('2026-11-30');
expect(visibleRange('week', '2026-12-09', 'Asia/Tokyo')).toEqual({
  from: '2026-12-06T15:00:00.000Z', to: '2026-12-13T15:00:00.000Z' });
expect(visibleRange('month', '2026-12-09', 'Asia/Tokyo')).toEqual({
  from: '2026-11-29T15:00:00.000Z', to: '2027-01-10T15:00:00.000Z' });
expect(shiftDate('month', '2027-01-31', 1)).toBe('2027-02-28');
expect(shiftDate('week', '2026-12-30', 1)).toBe('2027-01-06');
expect(parseCalendarParams({ view: 'year', date: 'abc' }, '2026-12-09')).toEqual({ view: 'week', date: '2026-12-09' });
expect(parseCalendarParams({ view: 'month', date: '2026-02-30' }, '2026-12-09')).toEqual({ view: 'month', date: '2026-12-09' });
```

- [x] **Step 2: 執行**：`pnpm vitest run src/lib/events/time.test.ts`，Expected：FAIL（模組不存在）。
- [x] **Step 3: 實作**：用 date-fns 的 `addDays`、`startOfWeek({ weekStartsOn: 1 })`、`addMonths` 等，時區轉換用 `@date-fns/tz` 的 `TZDate`。
- [x] **Step 4: 執行**：同上，Expected：PASS。
- [x] **Step 5: Commit** `feat(events): add date and timezone helpers`

### Task 3: 常數、重疊排版、進捗建議

**Files:**
- Create：
  - `src/lib/events/constants.ts`
  - `src/lib/events/layout.ts`、`layout.test.ts`
  - `src/lib/events/suggest.ts`、`suggest.test.ts`
- Modify: `src/messages/ja.ts`（`events` 區塊：種類、形式的名稱）

**Interfaces:**
- Produces：
  - `EVENT_KINDS = ['casual','first','second','final','other','agent'] as const`、`type EventKind`
  - `EVENT_FORMATS = ['online','onsite','phone'] as const`、`type EventFormat`
  - `ja.events.kinds: Record<EventKind, string>`、`ja.events.formats: Record<EventFormat, string>`
  - `placeInDay(startLocal: LocalDateTime, endLocal: LocalDateTime): { day: LocalDate; startMin: number; endMin: number }`：endMin 最多 1440；結束在別天時截在 1440。
  - `layoutDay<T extends { id: string; startMin: number; endMin: number }>(items: T[]): Map<string, { col: number; cols: number }>`：互相重疊的一群平分寬度。只是首尾相接（A 結束 = B 開始）不算重疊。
  - `suggestStatus(kind: EventKind, currentOptionId: string, options: StatusOption[]): StatusOption | null`（`StatusOption` 來自 `@/lib/applications/types`）

`suggestStatus` 的規則（spec「進捗連動」）：
1. 只處理 first、second、final，其他種類回傳 null。
2. 找出對應選項：先找 label 等於 `ja.events.kinds[kind]` 的選項；找不到時，找 stage 等於 `{ first: 2, second: 2, final: 3 }[kind]` 的選項中 sortOrder 最小的。
3. 對應選項的 sortOrder 大於目前選項的 sortOrder 才回傳，否則回傳 null。

- [x] **Step 1: 寫失敗的測試**（options 用 `DEFAULT_STATUS_OPTIONS` 加上 id）
  - `suggest`：
    - 「書類審査中」＋ first → 「一次面接」。
    - 「一次面接」＋ second → 「二次面接」。
    - 「二次面接」＋ first → null。
    - 「内定」＋ final → null。
    - agent、casual、other → null。
    - 把「一次面接」改名成「1次」後，「書類審査中」＋ first → 「1次」（同階段 stage 2、排序最前面的選項）。
  - `layout`：
    - A 10:00–11:00、B 10:30–11:30 → 都是 `cols: 2`，col 分別是 0 和 1。
    - A 10:00–11:00、B 11:00–12:00 → 都是 `cols: 1`。
    - 單獨一筆 → `{ col: 0, cols: 1 }`。
  - `placeInDay('2026-12-09T23:00', '2026-12-10T01:00')` → `{ day: '2026-12-09', startMin: 1380, endMin: 1440 }`。
- [x] **Step 2: 執行**：`pnpm vitest run src/lib/events`，Expected：FAIL。
- [x] **Step 3: 實作** 上面的三個檔案與 ja 文字。
- [x] **Step 4: 執行**：同上，Expected：PASS。
- [x] **Step 5: Commit** `feat(events): add event kinds, day layout and status suggestion`

### Task 4: server：查詢與新增／編輯／刪除

**Files:**
- Create：
  - `src/lib/events/types.ts`
  - `src/lib/events/schemas.ts`
  - `src/lib/events/queries.ts`
  - `src/lib/events/actions.ts`
- Modify: `src/messages/ja.ts`（`ja.events` 的錯誤訊息）
- Test: `tests/db/events.test.ts`

**Interfaces:**
- Consumes：
  - Task 1 的 `events`。
  - Task 2 的 `localToUtc`、`utcToLocal`、`visibleRange`、`parseCalendarParams`。
  - Task 3 的 `suggestStatus`。
  - `getOwnedWorkspace`、`getProfile`、`todayIn`、`ensureWritable`、`withUser`。
- Produces：
  - `type CalendarEvent = { id: string; kind: EventKind; applicationId: string | null; company: string | null; counterpart: string; startsAt: string; endsAt: string; format: EventFormat | null; location: string; note: string }`（company 從 applications join 出來）
  - `type EventInput = { kind: EventKind; applicationId: string | null; counterpart: string; start: LocalDateTime; end: LocalDateTime; format: EventFormat | null; location: string; note: string }`
  - `type EventResult = ActionResult & { event?: CalendarEvent; suggestion?: { applicationId: string; option: StatusOption } }`
  - `createEvent(workspaceId: string, input: EventInput): Promise<EventResult>`
  - `updateEvent(workspaceId: string, eventId: string, input: EventInput): Promise<EventResult>`
  - `deleteEvent(workspaceId: string, eventId: string): Promise<ActionResult>`
  - `loadCalendarPage(workspaceId: string, sp: { view?: string; date?: string }): Promise<{ workspace: Workspace; timezone: string; today: LocalDate; view: CalendarView; date: LocalDate; events: CalendarEvent[]; applications: { id: string; company: string; jobTitle: string }[] }>`：events 是和 `visibleRange` 有重疊的行程（`starts_at < to and ends_at > from`），依 starts_at 排序。applications 依公司名稱排序。
- 新增的 ja 錯誤訊息：`invalidKind`、`invalidFormat`、`invalidTime`、`endBeforeStart`、`counterpartTooLong`、`locationTooLong`、`noteTooLong`、`notFound`、`applicationNotFound`。

action 的流程：
1. `writableWorkspace`。
2. zod 驗證（trim counterpart、location、note；時間格式要符合 LocalDateTime）。
3. 用使用者時區把 start、end 轉成 UTC，並檢查 end > start。
4. 進入 `withUser` 交易：
   - applicationId 不是 null 時，確認是這個 workspace 的應募，否則回傳 `applicationNotFound`。
   - 寫入。
   - 計算 suggestion：新增時，有連結應募就算；編輯時，kind 或 applicationId 有變才算。
5. `revalidatePath` layout。

錯誤處理沿用 applications/actions.ts 的 `ActionError`／`toError` 寫法。如果要共用，把它們搬到 `src/lib/action-errors.ts`，applications 那邊也改成引用。

- [x] **Step 1: 寫失敗的 db 測試**（照 `tests/db/status-options.test.ts` 的寫法：`createTestUser`、`makeWorkspace`、`admin`）：
  - `creates an event and stores UTC`：`start: '2026-12-09T10:00'`（Asia/Tokyo）→ DB 的 `starts_at` 是 `2026-12-09T01:00Z`；回傳的 event 帶 company。
  - `creates an agent meeting without an application`：applicationId null、counterpart 'doda 山田さん' → ok，沒有 suggestion。
  - `suggests the next status`：應募在「書類審査中」，新增 first → `suggestion.option.label === '一次面接'`；應募的進捗不變。
  - `does not suggest on edit when kind and application are unchanged`：只改備註 → 沒有 suggestion。
  - `suggests on edit when kind changes`：first 改成 final，應募在「一次面接」→ 建議「最終面接」。
  - 拒絕的情況，都要確認 events 的筆數不變：
    - end ≤ start → `endBeforeStart`。
    - 別的 workspace 的應募 → `applicationNotFound`。
    - kind 'lunch' → `invalidKind`。
    - counterpart 101 字 → `counterpartTooLong`。
    - 封存的 workspace → `ja.workspace.archivedReadOnly`。
  - `updates and deletes`：
    - 改時間後 DB 的值更新。
    - 刪除後該筆不存在。
    - 別的 workspace 的 eventId → `notFound`。
  - `deletes events with their application`：用 admin 刪除應募 → 它的行程也不見了。
  - `loadCalendarPage returns events overlapping the range`：週檢視時，前一週日曜 23:00–翌 1:00 的行程要包含在內，範圍外的不包含。這個測試要 mock `next/navigation` 的 `notFound`，照現有 db 測試的方式。
- [x] **Step 2: 執行**：`pnpm vitest run tests/db/events.test.ts`，Expected：FAIL。
- [x] **Step 3: 實作** types、schemas、queries、actions。
- [x] **Step 4: 執行**：同上，Expected：PASS。接著跑 `pnpm test`，確認 applications 的測試仍然全部通過（如果搬了 toError）。
- [x] **Step 5: Commit** `feat(events): add event queries and actions`

### Task 5: 行事曆畫面（顯示）

**Files:**
- Modify: `src/app/(app)/workspaces/[workspaceId]/calendar/page.tsx`
- Create（同一個資料夾）：
  - `calendar-view.tsx`（client，持有選取狀態）
  - `calendar-toolbar.tsx`
  - `week-grid.tsx`
  - `month-grid.tsx`
  - `event-chip.tsx`
  - `calendar.test.tsx`
- Modify: `src/messages/ja.ts`（`ja.calendar`：`today`、`prev`、`next`、`month`、`week`、`more(n)`、期間標題的格式）

**Interfaces:**
- Consumes：Task 4 的 `loadCalendarPage`、`CalendarEvent`；Task 2、3 的函式。
- Produces：
  - `CalendarView` 元件，props：`{ workspaceId, readOnly, timezone, today, view, date, events, applications }`。
  - 內部回呼 `onSlotClick(start: LocalDateTime)` 和 `onEventClick(event: CalendarEvent, anchor: HTMLElement)`，Task 6 接上。

畫面：
- 上方工具列：
  - 前、今日、後用 `<Link>` 改 `?view=&date=`（`shiftDate`）。
  - 標題：週是「2026年12月7日〜13日」，月是「2026年12月」。
  - 月／週切換。
- 週檢視：
  - 48 個 30 分鐘的格子。每一格都是 `<button aria-label="12/9 10:00">`，點了呼叫 `onSlotClick`。
  - 行程用 `placeInDay`＋`layoutDay` 決定位置，絕對定位。
  - 掛載時把捲動容器捲到 8:00。
- 月檢視：
  - 每天一格。點日期格空白處 → `onSlotClick('<day>T10:00')`。
  - 每天最多 3 個 chip，超過的顯示 `more(n)`，連到 `?view=week&date=<day>`。
  - 不屬於當月的日期用淡色。
- chip 文字：`(company ?? counterpart ?? '') ｜ 種類`，前面加上開始時間 `HH:mm`；company 和 counterpart 都空時只顯示種類。顏色依種類（agent 和面試用不同顏色）。
- 今天的那一欄或那一格要標示出來。

- [x] **Step 1: 寫失敗的 component 測試**
  - 週檢視：
    - 顯示 7 個日期標題。
    - 一筆 `A社｜一次面接` 顯示為 `10:00 A社｜一次面接`（timezone Asia/Tokyo，startsAt `2026-12-09T01:00:00.000Z`）。
    - 沒有 company 時顯示 `doda 山田さん｜エージェント面談`。
  - 月檢視：
    - 同一天 5 筆時，顯示 3 個 chip 和「他 2 件」。
    - 「他 2 件」連到 `?view=week&date=2026-12-09`。
  - 「次へ」在週檢視時連到 `?view=week&date=2026-12-16`。
  - readOnly 時，點空白格不會呼叫 `onSlotClick`；月檢視不顯示可點的按鈕。
- [x] **Step 2: 執行**：`pnpm vitest run "src/app/(app)/workspaces/[workspaceId]/calendar"`，Expected：FAIL。
- [x] **Step 3: 實作** page 和元件。page 照 applications/page.tsx 的寫法：讀 `searchParams` 後呼叫 `loadCalendarPage`。
- [x] **Step 4: 執行**：同上，Expected：PASS。
- [x] **Step 5: Commit** `feat(calendar): render month and week views`

### Task 6: 新增、編輯、刪除與進捗詢問（操作）

**Files:**
- Create（calendar 資料夾）：
  - `event-form-dialog.tsx`
  - `event-card.tsx`
  - `status-prompt.tsx`
  - `event-form.test.tsx`
- Modify: `calendar-view.tsx`、`src/messages/ja.ts`

**Interfaces:**
- Consumes：Task 4 的 `createEvent`、`updateEvent`、`deleteEvent`、`EventResult`；`changeStatus(workspaceId, [applicationId], optionId)`（`src/lib/applications/actions.ts`）；Task 2 的 `utcToLocal`、`addMinutesLocal`。
- 新增 ja 文字：
  - 欄位名稱：種類、応募、相手、開始、終了、形式、リンク・場所、メモ。
  - 按鈕：`create`、`edit`、`delete`、`save`、`cancel`。
  - `confirmDelete`、`openApplication`、`noApplication`（應募下拉的「なし」）、`statusPrompt(label)`（「進捗を『{label}』に変更しますか？」）、`statusChanged`。

行為：
- **表單 dialog**（照 `import-dialog.tsx` 的 `role="dialog"` 寫法）：
  - 新增時，開始帶入點到的時間，結束是開始 + 60 分。
  - 改開始時間時，結束跟著平移，保持原本的長度（`addMinutesLocal`）。
  - 應募是可以輸入公司名稱過濾的下拉選單，有「なし」可以清空。
  - 儲存成功 → 關閉 dialog、`router.refresh()`。有 suggestion 時開啟 `status-prompt`。
  - 失敗 → 在 dialog 裡顯示錯誤，保留已輸入的值。
- **行程卡片**：
  - 顯示在被點的 chip 旁邊，按 Esc 或點外面會關閉。
  - 內容：標題、種類、日期時間、形式、連結或地點（是 http 開頭時做成連結）、備註。
  - 未封存時有「編輯」（開表單 dialog，帶入現有的值）和「刪除」（`window.confirm` 後呼叫 `deleteEvent`）。
  - 有 applicationId 時有「応募を開く」，連到 `/workspaces/[id]/applications?app=<id>`。
- **進捗詢問**：確定 → `changeStatus` → 顯示 `statusChanged`；取消 → 什麼都不做。

- [x] **Step 1: 寫失敗的 component 測試**（mock 上面列的 actions 和 `next/navigation`）
  - 點週檢視 `12/9 10:00` 那一格 → 表單出現，開始是 `2026-12-09T10:00`、結束是 `2026-12-09T11:00`。
  - 開始改成 `2026-12-09T13:00` → 結束變成 `2026-12-09T14:00`。
  - 結束改成 11:30 後，再把開始改成 12:00 → 結束是 13:30（保持 90 分）。
  - 送出時 `createEvent` 收到的 input：`applicationId: null`、counterpart trim 過；在下拉選了「A社」→ 收到 A社的 id；再選「なし」→ null。
  - `createEvent` 回傳 suggestion → 出現「進捗を『一次面接』に変更しますか？」。按確定 → `changeStatus('w', ['app1'], 'opt1')`；按取消 → 沒有呼叫。
  - `createEvent` 回傳 `{ ok: false, error }` → 顯示 error，dialog 不關，輸入值還在。
  - 點行程 → 卡片顯示「応募を開く」，連結是 `/workspaces/w/applications?app=app1`；沒有 applicationId 時不顯示。
  - 卡片按「刪除」→ confirm 為 true 時呼叫 `deleteEvent`；為 false 時不呼叫。
  - readOnly：卡片沒有編輯和刪除。
- [x] **Step 2: 執行**：`pnpm vitest run "src/app/(app)/workspaces/[workspaceId]/calendar"`，Expected：FAIL。
- [x] **Step 3: 實作**。
- [x] **Step 4: 執行**：同上，Expected：PASS。
- [x] **Step 5: Commit** `feat(calendar): create, edit and delete events from the calendar`

### Task 7: 規格同步與整體檢查

**Files:**
- Modify: `phase_1.md`

- [x] **Step 1: 改寫 `phase_1.md`**：
  - 第 5 節：
    - 「面試」改成「行程」，種類加上エージェント面談。
    - 應募改成選填，加上「相手」欄位，形式改成選填。
    - 點事件改成開啟卡片（卡片上有「応募を開く」）；新增和編輯都在行事曆上。
    - 進捗連動加上對應規則，並寫明編輯時也會檢查。
    - 刪除應募時一併刪除它的行程。
    - 一週從月曜開始。
    - 「即將到來清單」和 Email 提醒保留，用語從「面試」改成「行程」。
  - 第 8 節行事曆那一列，以及第 9 節資料表（interviews 改成 events，列出欄位）。
- [x] **Step 2: 整體檢查**：`pnpm exec tsc --noEmit`、`pnpm lint`、`pnpm test`、`pnpm build` 全部通過。
- [x] **Step 3: 手動確認交給使用者**：
  - 月檢視和週檢視的切換、前後移動。
  - 點空白處新增、點行程編輯或刪除。
  - 跨午夜的行程、重疊的行程。
  - 進捗詢問。
  - 「応募を開く」能打開應募詳細側欄。
  - 封存的 workspace 只能看。
- [x] **Step 4: Commit** `docs: update phase_1 section 5 for calendar events`

## 實作差異

- Task 1：本機的 supabase CLI 不在 PATH，改用 `pnpm exec supabase`（Docker Desktop 和 `supabase start` 要先開）。
- Task 2：`time.ts` 多了 `toIso()`：Drizzle 的 `mode: 'string'` 回傳 `'2026-12-09 01:00:00+00'`，`CalendarEvent` 要的是 ISO。
- Task 4：`ActionError`／`toError` 照其他 actions 模組的做法各自保留一份，沒有抽成共用檔。
- Task 5：`WeekGrid`、`MonthGrid` 收 `date`（不是日期陣列），共用 `GridProps`。月檢視點空白處的按鈕蓋滿整格，名稱是 `ja.calendar.addOn('12/9')`（按鈕不能巢狀）。
- Task 6：
  - 應募選擇原本用原生 `<select>` 加過濾輸入框；PR 後依使用者要求改成自製的選擇器（`application-picker.tsx`）：按鈕打開後，搜尋框在清單上方，可搜公司名和職種，「なし」固定在最上面，方向鍵／Enter／Esc 操作。
  - 相手的範例文字放在 placeholder：放在 `Field` 的 hint 會被算進 label 的名稱。
  - 測試用 `fireEvent.change` 設定 datetime-local 的值：瀏覽器只在值完整時送出 change，jsdom 逐字輸入會變成空值。
- Task 7：補上計畫漏掉的規則（`phase_1.md` 的「更新日」：連結的行程變更時，應募的 updated_at 也要更新）。新增 `supabase/migrations/20261210000002_events_touch_application.sql`（security definer trigger），並在 `tests/db/events.test.ts` 加上測試。
- Step 3 的手動確認交給使用者。
- PR 後依使用者要求：月、週檢視的土日用紅字（`time.ts` 的 `isWeekend`）。國定假日先不做。
- PR 後修正規格：原本 spec 和 Task 3 寫成「允許重疊、並排顯示」，是撰寫 spec 時自行決定、沒有和使用者確認的。使用者的規則是同一個 workspace 的行程不能重疊（所有種類都算，首尾相接可以）：
  - `supabase/migrations/20261211000001_events_no_overlap.sql`：btree_gist ＋ exclusion constraint `events_no_overlap`（`workspace_id` ＝、`tstzrange(starts_at, ends_at, '[)')` 重疊）。
  - `createEvent`／`updateEvent` 先查重疊的行程，回傳 `ja.events.overlap(標題, 時間範圍)`；兩個分頁同時存檔時由 constraint 擋下（23P01 → `overlapUnknown`）。
  - `eventTitle` 從 `event-chip.tsx` 搬到 `src/lib/events/format.ts`（server 的錯誤訊息也要用），新增 `formatRange`。
  - Task 3 的 `layoutDay`（並排）刪除，週檢視的行程一律全寬。
- 最終審查後的修正：
  - 不存在的時間（夏令時間跳過的時段、2/30、1970 年以前或 2100 年以後）一律拒絕（`isValidLocal`），不再默默改成別的時間。
  - 新增、編輯表單點外面不會關閉，避免誤點丟掉輸入的內容。
