# 資料存取改用直連 Postgres 實作計畫（第一段）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **每完成一個 step 就把它打勾；實作和計畫不同時，同一個 commit 裡更新計畫。**

**Goal:** server 端所有資料讀寫改成「直連 Postgres，在交易裡以登入者身分執行，RLS 生效」，並關閉 Supabase Data API。

**Architecture:** 新增 `src/lib/db/`：用 postgres.js 以專用角色 `app_server` 連線，`withUser(fn)` 開交易、設定 `request.jwt.claims`、`set local role authenticated` 後交給 Drizzle 查詢。現有 workspace／profile 程式改用 `withUser`；supabase-js 只留給 Auth。

**Tech Stack:** Next.js 16.5、`drizzle-orm`、`postgres`（postgres.js）、Supabase 本機（Postgres 在 `127.0.0.1:54322`）。

**Spec:** `docs/superpowers/specs/2026-12-06-direct-db-and-applications-design.md`（第 1、3 節）

## Global Constraints

- 現階段不寫自動化測試；每個 task 的「確認」用 `pnpm exec tsc --noEmit`、`pnpm lint`、`pnpm build`，加上丟在 scratchpad 的一次性腳本（不提交）。
- 套件管理用 pnpm。
- `src/lib/db/` 只匯出 `withUser`、型別與錯誤輔助函式，**不匯出原始的 db／sql 物件**。
- 使用者 id 只能來自 `requireUser()`，`withUser` 不接受 user id 參數。
- `DATABASE_URL` 是 server 專用，不加 `NEXT_PUBLIC_`；`.env.example` 列出鍵、值留空。
- DB 結構以 `supabase/migrations/*.sql` 為準；Drizzle schema（`src/lib/db/schema.ts`）手寫、只寫欄位，改 migration 後同步修改並執行 `pnpm db:check` 比對。（原計畫用 `drizzle-kit pull` 產生，但它對這個 DB 產生的程式碼無法編譯，見 Task 1 Step 3。）
- 畫面文字集中在 `src/messages/ja.ts`。

## Review Focus

1. **忘了包 `withUser` 的查詢**：以 `app_server` 直接查任何 public 資料表都要 permission denied，不能回傳資料。→ Task 1 Step 4
2. **兩個帳號互相看不到**：A 用 `withUser` 查 B 的 workspace id 得到空結果（頁面 404）。→ Task 2 Step 5
3. **封存的 workspace 改名**：server action 擋下；繞過 server action 直接在 `withUser` 裡 update 也被 trigger 擋下，畫面顯示 `ja.workspace.archivedReadOnly` 而不是 500。→ Task 2 Step 5
4. **DB 檢查擋下的錯誤**（時區、寄送時間）：Drizzle 會把 PostgresError 包在 `cause` 裡，錯誤對照要拆開來看，否則全部變成「發生錯誤」。→ Task 2 Step 5
5. **建立 workspace 中途失敗**：預設選項沒有寫進去時，workspace 也不能留下（同一筆交易）。→ Task 2 Step 5

---

## 檔案結構

```
supabase/migrations/20261207000001_app_server_role.sql   # app_server 角色
supabase/migrations/20261207000002_drop_create_workspace.sql
supabase/seed.sql                                        # 本機：app_server 可登入
src/lib/db/client.ts          # postgres.js 連線（單例），不匯出到 db/ 以外
src/lib/db/index.ts           # withUser、DbTx 型別
src/lib/db/errors.ts          # pgErrorOf()
src/lib/db/schema.ts          # 手寫的 Drizzle 資料表定義（只有欄位）
scripts/check-db-schema.mjs   # pnpm db:check：比對 schema.ts 與 DB 欄位
src/lib/workspaces/defaults.ts  # 12 個預設進捗選項
```

---

### Task 1: 連線、`app_server` 角色、`withUser`

**Files:**
- Create: `supabase/migrations/20261207000001_app_server_role.sql`、`supabase/seed.sql`、`src/lib/db/{client,index,errors,schema}.ts`、`scripts/check-db-schema.mjs`
- Modify: `package.json`（依賴、script）、`.env.local`、`.env.example`

**Interfaces:**
- Produces:
  - `type DbTx`（Drizzle 交易物件的型別）
  - `withUser<T>(fn: (tx: DbTx, user: User) => Promise<T>): Promise<T>`（`src/lib/db/index.ts`，`import 'server-only'`）。`User` 是 `@supabase/supabase-js` 的型別，來自 `requireUser()`。
  - `pgErrorOf(e: unknown): { message: string; code?: string; constraint?: string } | null`（`errors.ts`）：往 `cause` 找 postgres.js 的 `PostgresError`，找不到回傳 null。
  - Drizzle schema：`src/lib/db/schema.ts` 匯出 `workspaces`、`statusOptions`、`profiles`。
  - script `db:check`：比對 `schema.ts` 與本機 DB 的欄位名稱、型別、可否為 null。

- [x] **Step 1: 安裝套件**

```bash
pnpm add drizzle-orm postgres
```

- [x] **Step 2: migration 與 seed**

`20261207000001_app_server_role.sql`：

```sql
-- server 直連用的角色：本身沒有任何資料表權限，只能切換成 authenticated（RLS 生效）。
-- noinherit：不切換角色就拿不到 authenticated 的權限，忘了包 withUser 的查詢會直接失敗。
create role app_server noinherit nologin;
grant authenticated to app_server;
```

`supabase/seed.sql`（只在本機 `db reset` 時執行；正式環境的密碼在 dashboard 手動設定）：

```sql
alter role app_server with login password 'app_server_local';
```

`.env.local` 加：
- `DATABASE_URL=postgresql://app_server:app_server_local@127.0.0.1:54322/postgres`
- `DATABASE_ADMIN_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres`（只給 `pnpm db:check` 用）

`.env.example` 加同樣兩個鍵（值留空），並註解 `DATABASE_ADMIN_URL` 只在開發時使用。

Run: `pnpm exec supabase db reset`
Expected: 沒有錯誤。

- [x] **Step 3: 手寫 Drizzle schema 與比對腳本**

原計畫用 `drizzle-kit pull` 產生，實際產生的程式碼無法編譯（`default(')`、引用未定義的 `users`、`started_on` 的預設值被截斷），所以改成手寫：`src/lib/db/schema.ts` 只寫欄位（時間、日期用 `mode: 'string'`），check、外鍵、RLS 留在 SQL。另寫 `scripts/check-db-schema.mjs`（`pnpm db:check`）比對每個欄位的名稱、型別、可否為 null。

Run: `pnpm db:check`
Expected: `schema.ts matches DB (3 tables)`；故意把一個欄位改成不一致時會列出差異並失敗。

- [x] **Step 4: 實作 `client.ts`、`withUser`、`pgErrorOf`**

- `client.ts`：postgres.js 連 `DATABASE_URL`，`prepare: false`（正式環境走連線池的 transaction 模式）；開發時存在 `globalThis` 避免 HMR 重複建立連線。
- `withUser`：`requireUser()` → `db.transaction(async (tx) => { select set_config('request.jwt.claims', <json>, true); set local role authenticated; return fn(tx, user); })`。claims json 為 `{"sub": user.id, "role": "authenticated"}`，用參數綁定傳入，不要字串拼接。

確認（scratchpad 一次性腳本，用 postgres.js 以 `DATABASE_URL` 連線）：
- 不切換角色直接 `select * from public.workspaces` → permission denied。
- 在交易裡設定一個存在的使用者 claims ＋ `set local role authenticated` → 只查到該使用者的 workspace。

- [x] **Step 5: 確認**

Run: `pnpm exec tsc --noEmit && pnpm lint`
Expected: 沒有錯誤（這個 task 還沒有程式呼叫 `withUser`）。

- [x] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(db): direct Postgres connection with app_server role and withUser"
```

---

### Task 2: 現有程式改用 `withUser`、關閉 Data API

**Files:**
- Create: `src/lib/workspaces/defaults.ts`、`supabase/migrations/20261207000002_drop_create_workspace.sql`
- Modify: `src/lib/workspaces/{queries,actions}.ts`、`src/lib/profile/actions.ts`、`src/lib/auth/require-user.ts`、`supabase/config.jsonc`、`package.json`
- Delete: `src/lib/supabase/database.types.ts`、script `db:types`

**Interfaces:**
- Consumes: `withUser`、`DbTx`、`pgErrorOf`、`src/lib/db/schema.ts`（Task 1）
- Produces:
  - `DEFAULT_STATUS_OPTIONS: readonly { label: string; stage: number | null; color: string; sortOrder: number }[]`（`defaults.ts`，12 筆，值照 `20261205000002_workspaces.sql` 的 `create_workspace`）
  - `type Workspace`：改成 Drizzle 的 `typeof workspaces.$inferSelect`（欄位變成 camelCase：`ownerId`、`startedOn`、`archivedAt`、`createdAt`）。所有用到 `workspace.archived_at`、`started_on` 的頁面跟著改。
  - `getProfile()` 回傳 Drizzle 的 profile（`displayName`、`notifyEmail`、`timezone`、`digestEnabled`、`digestTime`）。
  - `listWorkspaces()`、`getOwnedWorkspace(id)`、`todayIn(tz)` 的簽名不變（仍用 React `cache`）。
  - `requireUser()` 改成回傳 `{ user }`，並用 React `cache` 包起來（同一個請求只向 Auth 驗證一次）；需要 supabase client 的地方（`signOut`、`deleteAccount` 登出）自己 `createClient()`。

- [x] **Step 1: `queries.ts` 改用 `withUser`**

`getOwnedWorkspace` 維持「不是 uuid、不存在、不是自己的 → `notFound()`」；RLS 已經限制只看得到自己的，查詢仍保留 `owner_id = user.id` 條件（雙重保險）。

- [x] **Step 2: `actions.ts`、`profile/actions.ts` 改用 `withUser`**

- `createWorkspace`：同一個 `withUser` 交易裡 insert workspace（`owner_id = user.id`）→ insert `DEFAULT_STATUS_OPTIONS` → redirect。`redirect()` 要在交易外呼叫（它會丟例外，放在交易裡會被當成失敗而 rollback）。
- `updateWorkspace`／`archiveWorkspace`／`unarchiveWorkspace`／`deleteWorkspace`：邏輯不變，換成 Drizzle 查詢。trigger 擋下時（`pgErrorOf(e)?.message` 含 `workspace is archived`）回傳 `ja.workspace.archivedReadOnly`。
- `updateProfile`：錯誤對照改用 `pgErrorOf`：message 含 `invalid timezone` → `invalidTimezone`；`constraint === 'profiles_digest_time_check'` → `invalidDigestTime`。
- `deleteAccount` 維持用 `createAdminClient().auth.admin.deleteUser`。

- [x] **Step 3: 刪除 `create_workspace`、型別檔，關閉 Data API**

`20261207000002_drop_create_workspace.sql`：`drop function public.create_workspace(text, date, text);`
`supabase/config.jsonc`：`api.enabled: false`，加註解「資料一律由 server 直連 Postgres；Data API 關閉，正式環境也要在 dashboard 關閉」。
刪除 `src/lib/supabase/database.types.ts` 和 `db:types` script；`server.ts`、`browser.ts`、`session.ts`、`admin.ts` 拿掉 `<Database>` 泛型。

Run: `pnpm exec supabase stop && pnpm exec supabase start && pnpm exec supabase db reset && pnpm db:check`
Expected: 沒有錯誤；`curl http://127.0.0.1:54321/rest/v1/workspaces` 不再回應資料（404 或連線錯誤）；`/auth/v1/health` 仍正常。

結果：`/rest/v1/workspaces` 回 503；`/auth/v1/health` 回 200。

- [x] **Step 4: 確認型別、lint、build**

Run: `pnpm build && pnpm exec tsc --noEmit && pnpm lint`
Expected: 沒有錯誤；`grep -rn "supabase\.\(from\|rpc\)\|\.from('" src` 沒有結果。

- [x] **Step 5: 重新驗證之前確認過的行為**

用 scratchpad 腳本（Auth admin API 建兩個測試帳號、透過 dev server 或直接用 `DATABASE_URL`＋設定 claims）：
- 新帳號建立 workspace 後有 12 個預設選項，sort_order 10–120。
- 建立 workspace 時讓預設選項的 insert 失敗（例如腳本裡在同一交易中插入重複 label）→ workspace 也沒有留下。
- A 查不到 B 的 workspace；A 打開 B 的 `/workspaces/<id>` 是 404。
- 封存後改名：server action 回傳 `archivedReadOnly`；直接在交易裡 update 被 trigger 擋下。
- `updateProfile` 送 `Mars/Base` → `invalidTimezone`；`20:03` → zod 先擋；直接在交易裡寫 `20:03` → constraint 擋下且 `pgErrorOf` 拿得到 `profiles_digest_time_check`。
- 刪除帳號後，profiles、workspaces、status_options 都沒有該使用者的資料。

結果：以上 16 項全部通過。腳本透過 dev server 用沒有 JS 的表單送出方式呼叫真正的 server action（建立、改名、封存、個人設定、刪除帳號），DB 層的檢查以 `app_server`＋claims 直接操作。另外確認 `/workspaces/abc`、不存在的 uuid（含 `/applications`）都是日文 404，未登入打開 `/settings` 會導向 `/login`。

- [x] **Step 6: 更新文件並 Commit**

部署清單（記在本計畫最下方）：正式環境設定 `app_server` 密碼、`DATABASE_URL` 用連線池 transaction 模式（使用者名稱格式 `app_server.<project-ref>`，部署時確認連線池支援自訂角色）、dashboard 關閉 Data API。

```bash
git add -A
git commit -m "refactor(db): use withUser for all data access; disable Data API"
```

---

## 部署清單（本計畫新增）

- 在 dashboard 的 SQL editor 執行 `alter role app_server with login password '<強密碼>'`。
- Vercel 設定 `DATABASE_URL`：Supabase 連線池（transaction 模式，port 6543），使用者 `app_server.<project-ref>`。部署前確認連線池接受自訂角色登入。
- dashboard → API 設定關閉 Data API。
