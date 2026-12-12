# 行事曆（第 2 份：首頁與應募詳細的行程清單）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 首頁列出今天起 14 天內的行程（每天一組）；應募詳細側欄加唯讀的「予定」區塊。點一筆都跳到行事曆那一週。

**Architecture:** 範圍、分組、顯示文字是 `src/lib/events/` 的純函式（unit 測試）。首頁是 server component，用新的 `loadHomePage` 讀資料，畫面元件只吃 props（component 測試）。側欄的 `fetchStatusHistory` 換成 `fetchApplicationDetail`，在同一個 `withUser` 交易裡讀進捗紀錄和行程；行程區塊是只吃 props 的元件。

**Tech Stack:** Next.js 16 App Router、Drizzle、Supabase Postgres、date-fns＋@date-fns/tz、Vitest、Testing Library。

**Spec:** `docs/superpowers/specs/2026-12-11-event-lists-design.md`

## Global Constraints

- UI 文字（日文）全部放在 `src/messages/ja.ts`；程式註解用中文；LF 換行。
- 所有資料存取透過 `withUser`；supabase-js 只用在 Auth。
- 日期、時間依 `profiles.timezone` 計算和顯示，不是瀏覽器或伺服器的時區。
- 每個 workspace 只顯示自己的行程。
- 首頁、側欄都不能新增、編輯行程。
- 行程連結一律是 `/workspaces/[workspaceId]/calendar?view=week&date=<開始日（使用者時區）>`。
- **不要執行 `supabase db reset`**；dev server 自己檢查完要關掉。
- 在 `feat/event-lists` 分支上做。

## Review Focus

1. **進行中的行程**（開始在現在之前、結束在之後）：要出現在首頁「今日」 → Task 1 `homeRange`／`groupByDay` 測試、Task 2 db 測試。
2. **使用者時區和 UTC 不同一天**（Asia/Tokyo 早上 8 點 = UTC 前一天 23 點）：分組和「今日」要照使用者時區 → Task 1 `groupByDay` 測試。
3. **跨午夜的行程**（23:00〜翌 1:00）：歸在開始那天，時間寫成「23:00〜12/12 01:00」 → Task 1 `formatTimeRange` 測試。
4. **第 14 天的邊界**：今天＋14 天那天 0:00 開始的行程不列，前一天 23:30 的列 → Task 1 `homeRange` 測試。
5. **同一 workspace 其他應募的行程、別人的應募**：不會出現在側欄 → Task 3 db 測試。

---

### Task 1: 純函式（範圍、分組、顯示文字、連結）

**Files:**
- Modify: `src/lib/events/time.ts`（加 `addDaysLocal`）、`src/lib/events/time.test.ts`
- Create: `src/lib/events/agenda.ts`、`src/lib/events/agenda.test.ts`
- Modify: `src/lib/events/format.ts`、`src/lib/events/format.test.ts`
- Modify: `src/messages/ja.ts`（加 `home` 區塊）

**Interfaces:**
- Produces:
  - `addDaysLocal(date: LocalDate, days: number): LocalDate`（time.ts）
  - `HOME_DAYS = 14`、`homeRange(now: string, today: LocalDate, tz: string): { from: string; to: string }`：from = now（ISO），to = `localToUtc(addDaysLocal(today, 14) + 'T00:00', tz)`。查詢條件是 `ends_at > from and starts_at < to`。
  - `type DayGroup = { date: LocalDate; events: CalendarEvent[] }`；`groupByDay(events: CalendarEvent[], tz: string): DayGroup[]`：依開始時間的使用者時區日期分組，保持輸入順序（已照 starts_at 排序），沒有行程的日子不產生。（agenda.ts）
  - `formatDayLabel(date: LocalDate, today?: LocalDate): string`：`'12/15（火）'`；給了 today 時，今天是 `'今日 12/11（金）'`、明天是 `'明日 12/12（土）'`。曜日用 `ja.calendar.weekdays`（月曜開始）。（format.ts）
  - `formatTimeRange(start: LocalDateTime, end: LocalDateTime): string`：同一天 `'14:00〜15:00'`，跨日 `'23:00〜12/12 01:00'`。（format.ts）
  - `calendarWeekHref(workspaceId: string, startsAt: string, tz: string): string`（format.ts）
  - `ja.home = { title: '今後の予定（14日間）', today: '今日', tomorrow: '明日', empty: '14日以内の予定はありません。', openCalendar: 'カレンダーを開く' }`

- [x] **Step 1: 寫失敗的測試**

`time.test.ts`：
- `addDaysLocal('2026-12-31', 1)` → `'2027-01-01'`；`addDaysLocal('2026-12-11', 14)` → `'2026-12-25'`。

`agenda.test.ts`（行程用一個 `ev(startsAt, endsAt)` helper 產生 `CalendarEvent`）：
- `homeRange('2026-12-11T05:00:00.000Z', '2026-12-11', 'Asia/Tokyo')` → `{ from: '2026-12-11T05:00:00.000Z', to: '2026-12-24T15:00:00.000Z' }`（12/25 0:00 JST）。
- `groupByDay`，tz `Asia/Tokyo`：
  - `2026-12-10T23:30:00Z`（JST 12/11 08:30）和 `2026-12-11T05:00:00Z`（JST 14:00）同在 `'2026-12-11'`。
  - `2026-12-11T14:30:00Z`（JST 12/11 23:30，跨到 12/12）歸在 `'2026-12-11'`。
  - 中間沒有行程的日期不出現；結果 `[{date:'2026-12-11', events:[3 筆]}, {date:'2026-12-15', events:[1 筆]}]`，events 順序和輸入相同。
- 同一批 UTC 時間，tz `America/New_York` 分組結果不同（`2026-12-11T05:00:00Z` → `'2026-12-11'` 00:00 NY；`2026-12-11T04:30:00Z` → `'2026-12-10'`）。

`format.test.ts`：
- `formatDayLabel('2026-12-15')` → `'12/15（火）'`；`formatDayLabel('2026-12-11', '2026-12-11')` → `'今日 12/11（金）'`；`formatDayLabel('2026-12-12', '2026-12-11')` → `'明日 12/12（土）'`；`formatDayLabel('2026-12-13', '2026-12-11')` → `'12/13（日）'`；`formatDayLabel('2027-01-01', '2026-12-31')` → `'明日 1/1（金）'`。
- `formatTimeRange('2026-12-11T14:00', '2026-12-11T15:00')` → `'14:00〜15:00'`；`formatTimeRange('2026-12-11T23:00', '2026-12-12T01:00')` → `'23:00〜12/12 01:00'`。
- `calendarWeekHref('w1', '2026-12-11T15:30:00.000Z', 'Asia/Tokyo')` → `'/workspaces/w1/calendar?view=week&date=2026-12-12'`。

- [x] **Step 2: 執行，確認失敗**

Run: `pnpm exec vitest run --project unit src/lib/events`
Expected: FAIL（函式不存在）

- [x] **Step 3: 實作**

`addDaysLocal` 用既有的 `naive()`＋`addDays`。`groupByDay` 用 `utcToLocal(e.startsAt, tz).slice(0, 10)` 取日期。`formatDayLabel` 的曜日用 `naive` 的 `getDay()` 換成月曜開始的索引（`(getDay() + 6) % 7`）；需要的話在 time.ts 匯出一個 `weekdayIndex(date: LocalDate): number`。`ja.home` 照 Interfaces 加入。

- [x] **Step 4: 執行，確認通過**

Run: `pnpm exec vitest run --project unit src/lib/events`
Expected: PASS

- [x] **Step 5: Commit**

```bash
git add src/lib/events src/messages/ja.ts
git commit -m "feat: 首頁行程清單的範圍、分組與顯示文字"
```

---

### Task 2: 首頁

**Files:**
- Modify: `src/lib/events/queries.ts`（加 `loadHomePage`）
- Modify: `tests/db/events.test.ts`（新 describe）
- Create: `src/app/(app)/workspaces/[workspaceId]/upcoming-events.tsx`、`src/app/(app)/workspaces/[workspaceId]/upcoming-events.test.tsx`
- Modify: `src/app/(app)/workspaces/[workspaceId]/page.tsx`
- Modify: `src/messages/ja.ts`（`placeholder.comingSoon` 沒人用了就刪掉）

**Interfaces:**
- Consumes: Task 1 的 `homeRange`、`groupByDay`、`DayGroup`、`formatDayLabel`、`formatTimeRange`、`calendarWeekHref`、`ja.home`；既有的 `eventColumns`、`toCalendarEvent`、`getOwnedWorkspace`、`getProfile`、`todayIn`。
- Produces:
  - `loadHomePage(workspaceId: string): Promise<{ workspace: Workspace; timezone: string; today: LocalDate; events: CalendarEvent[] }>`：`now = new Date().toISOString()`，條件 `workspace_id = ws and ends_at > from and starts_at < to`，依 starts_at 排序，left join applications 取 company。
  - `UpcomingEvents({ workspaceId, timezone, today, events }: { workspaceId: string; timezone: string; today: LocalDate; events: CalendarEvent[] })`：不加 `'use client'`。

- [x] **Step 1: 寫失敗的 db 測試**（`describe('loadHomePage')`）

以真實的現在為基準，用 admin 直接 insert（時間互不重疊）：已結束（2 小時前〜1 小時前）、進行中（30 分前〜30 分後）、3 天後、20 天後、另一個 workspace 的 3 天後；進行中那筆連結 `addApp('A社')`。
- 回傳的 events 只有「進行中」和「3 天後」兩筆，依序排列；進行中那筆 `company === 'A社'`。
- `timezone`、`today` 和 profile 一致（`today === todayIn(timezone)`）。

- [x] **Step 2: 寫失敗的 component 測試**（`upcoming-events.test.tsx`）

events 用固定 ISO，timezone `Asia/Tokyo`，today `'2026-12-11'`：
- 標題 `ja.home.title` 顯示。
- 有 `'今日 12/11（金）'` 和 `'12/15（火）'` 兩個日期標題，沒有沒行程的日子。
- 一筆顯示 `'14:00〜15:00'`、`'A社｜一次面接'`、`'オンライン'`；format 為 null 的那筆不顯示形式。
- 每筆是連結，href 為 `/workspaces/w/calendar?view=week&date=2026-12-11`。
- events 為空：顯示 `ja.home.empty`，以及 href `/workspaces/w/calendar` 的 `ja.home.openCalendar` 連結。

- [x] **Step 3: 執行，確認失敗**

Run: `pnpm exec vitest run --project db tests/db/events.test.ts` 和 `pnpm exec vitest run --project component upcoming-events`
Expected: FAIL

- [x] **Step 4: 實作 `loadHomePage`、`UpcomingEvents`，`page.tsx` 改成讀 `loadHomePage` 並渲染**

`page.tsx` 保留 `<h1>{ja.nav.home}</h1>`，下面放 `UpcomingEvents`。日期標題用 `<h3>`，每天的行程用 `<ul>`；樣式沿用現有畫面（stone 色系、`text-sm`）。

- [x] **Step 5: 執行，確認通過**

Run: 同 Step 3
Expected: PASS

- [x] **Step 6: Commit**

```bash
git add src tests
git commit -m "feat: 首頁顯示未來 14 天的行程"
```

---

### Task 3: 應募詳細側欄的「予定」

**Files:**
- Modify: `src/lib/applications/queries.ts`（`getApplicationHistory` → `getApplicationDetail`）
- Modify: `src/lib/applications/actions.ts`（`fetchStatusHistory` → `fetchApplicationDetail`）
- Modify: `src/lib/applications/types.ts`（加 `ApplicationDetail`）
- Create: `src/app/(app)/workspaces/[workspaceId]/applications/application-events.tsx`、`application-events.test.tsx`
- Modify: `src/app/(app)/workspaces/[workspaceId]/applications/detail-panel.tsx`
- Modify: `tests/db/applications.test.ts:155`、`tests/db/isolation.test.ts:75-79`、`tests/db/events.test.ts`
- Modify: `src/messages/ja.ts`（`applications.detail.events: '予定'`、`noEvents: '予定はありません。'`）

**Interfaces:**
- Consumes: Task 1 的 `formatDayLabel`、`formatTimeRange`、`calendarWeekHref`；既有的 `eventColumns`、`toCalendarEvent`。
- Produces:
  - `type ApplicationDetail = { history: StatusChange[]; events: CalendarEvent[] }`
  - `getApplicationDetail(workspaceId, applicationId): Promise<ApplicationDetail>`：`getOwnedWorkspace` 後在一個 `withUser` 裡跑兩個 SELECT。history 同現在（新的在前）；events 條件 `events.workspace_id = ws and events.application_id = applicationId`，依 starts_at 由舊到新。
  - `fetchApplicationDetail(workspaceId: string, applicationId: string): Promise<ApplicationDetail>`：id 不是 UUID 回傳 `{ history: [], events: [] }`。
  - `ApplicationEvents({ workspaceId, timezone, events, now }: { ...; events: CalendarEvent[]; now: number })`

- [x] **Step 1: 改 db 測試（先失敗）**

- `applications.test.ts:155`：改成 `expect((await fetchApplicationDetail(ws.id, row.id)).history).toHaveLength(1)`。
- `isolation.test.ts`：`fetchApplicationDetail(wsA.id, appB)` resolves `{ history: [], events: [] }`；`fetchApplicationDetail(wsB.id, appB)` 是 notFound。
- `events.test.ts` 新 describe `'fetchApplicationDetail'`：A社有 12/16 和 12/2 兩筆、B社（同 workspace）一筆、沒連結應募一筆 → A社的 events 只有兩筆，順序 12/2、12/16，`company === 'A社'`。

- [x] **Step 2: 寫失敗的 component 測試**（`application-events.test.tsx`）

`now` 固定為 `Date.parse('2026-12-10T00:00:00Z')`，timezone `Asia/Tokyo`：
- 兩筆依傳入順序顯示，文字含 `'12/2（水）'`、`'10:00〜10:30'`、`'カジュアル面談'`。
- 已結束的那筆（ends_at ≤ now）有淡色的標記（例如 `data-past="true"`，樣式自訂），未來那筆沒有。
- 每筆是連結，href 為 `calendarWeekHref` 的結果。
- events 為空：顯示 `ja.applications.detail.noEvents`。

- [x] **Step 3: 執行，確認失敗**

Run: `pnpm exec vitest run --project db tests/db` 和 `pnpm exec vitest run --project component application-events`
Expected: FAIL

- [x] **Step 4: 實作**

`detail-panel.tsx`：`history` state 換成 `detail: ApplicationDetail | null`，呼叫 `fetchApplicationDetail`（觸發時機不變：開啟、`row.updatedAt` 變了），失敗時設成 `{ history: [], events: [] }`。在 `<dl>` 和「進捗の履歴」之間加 `<section>`：標題 `t.events`，讀取中顯示「…」，讀到後渲染 `<ApplicationEvents now={Date.now()} …/>`。刪掉 `getApplicationHistory`、`fetchStatusHistory`。

- [x] **Step 5: 執行，確認通過**

Run: `pnpm test`
Expected: 全部 PASS

- [x] **Step 6: Commit**

```bash
git add src tests
git commit -m "feat: 應募詳細側欄顯示這筆應募的行程"
```

---

### Task 4: 收尾

**Files:**
- Modify: 本計畫（打勾、實作差異）、`phase_1.md`（已在設計時改好，確認一致）

- [x] **Step 1: 全部檢查**

Run: `pnpm test`、`pnpm exec tsc --noEmit`、`pnpm lint`、`pnpm build`
Expected: 全部通過，沒有錯誤

- [ ] **Step 2: 自己開 dev server 看首頁和側欄，確認後關掉**（沒做：要登入才看得到，交給使用者人工確認）

- [x] **Step 3: 把和計畫不同的地方寫進本文件最後的「實作差異」，commit**

```bash
git add docs phase_1.md
git commit -m "docs: 行事曆第 2 份的計畫進度"
```

## 實作差異

- **側欄的 `now`**：計畫寫 `<ApplicationEvents now={Date.now()} …/>`，但在 render 裡呼叫 `Date.now()` 違反 lint 規則 `react-hooks/purity`。改成讀到資料時把當下時間存進 state（`loadedAt`），所以側欄開著時行程剛好結束，要等下次重新讀取才會變淡。
- **首頁只讀一次時間**：`loadHomePage` 原本用 `todayIn()` 和 `new Date()` 各讀一次時鐘，剛好跨午夜時會差一天。改成只讀一次，`today` 由同一個時間推出（最終審查的建議）。
- **已結束的行程**：除了變淡（`text-stone-500`，原本 `text-stone-400` 對比不足），另外加一個只給螢幕閱讀器的「終了」文字（最終審查的建議）。
- **首頁標題**：設計文件的草圖寫「予定（14日間）」，實作用「今後の予定（14日間）」。
- **計畫的筆誤**：Task 1 Interfaces 原本寫 `'12/15（月）'`，2026-12-15 是火曜，已改。
- `ja.placeholder.comingSoon` 已沒有地方使用，刪除。
- `phase_1.md` 的首頁分組說明改成每天一組（最終審查發現原本還寫「今天、明天、之後」）。
