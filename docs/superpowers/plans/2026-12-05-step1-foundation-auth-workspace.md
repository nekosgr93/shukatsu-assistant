# Step 1 基礎建設＋帳號與 Workspace 實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 建好專案骨架（Next.js＋本機 Supabase），完成 phase_1.md 第 1 節（使用者管理）與第 2 節（Workspace 管理），讓使用者能註冊、登入、建立／切換／編輯／封存／刪除 workspace。

**Architecture:** Next.js App Router 負責頁面與 server actions；每個 server action 自己確認登入身分與 workspace 擁有者。資料與登入交給 Supabase（本機用 Supabase CLI＋Docker），所有資料表啟用 RLS，封存的唯讀限制在 DB 層（RLS＋trigger）和 server action 層各擋一次。

**Tech Stack:** Next.js（App Router、TypeScript、Tailwind，用 `create-next-app@latest` 當下的版本）、`@supabase/ssr`、`@supabase/supabase-js`、Supabase CLI、zod。

**Spec:** `phase_1.md`（第 1、2、8、10、11 節）

**不在本計畫範圍：** 自動化測試（現階段不做）、應募列表、統計、進捗選項的編輯畫面（下一份計畫）、行事曆、彙整信、職缺匯入、CSV 匯入、背景工作。本計畫只建立 `status_options` 資料表並在建立 workspace 時帶入預設選項。

## Global Constraints

- 介面語言預設日文；所有畫面文字集中在 `src/messages/ja.ts`，不在元件裡寫死。
- 所有時間以 UTC 儲存；時區預設 `Asia/Tokyo`。
- 所有資料表啟用 RLS，規則是「只有 workspace 的 owner 能讀寫」。
- 每個 server action 自己確認登入身分和 workspace 擁有者，不只靠 middleware／proxy。
- 封存的 workspace 拒絕所有寫入（取消封存與刪除除外），server action 和 DB 兩邊都擋。
- Email 註冊要先點驗證信才能使用；密碼重設連結 1 小時內有效。
- 登入、註冊、密碼重設有頻率限制。
- 開啟 Dependabot，追蹤 Next.js 和 React 的安全更新。

## Review Focus

規格沒明寫、但使用者一定會遇到的情況，實作時要照這裡處理：

1. **用已經註冊過的 Email 再註冊一次**：顯示和正常註冊相同的「請確認信箱」訊息，不報錯，也不透露帳號存在。→ Task 4
2. **過期、已用過或亂填的驗證／重設連結**：顯示錯誤頁並提供重新寄送的入口，不能出現 500。→ Task 3
3. **打開別人的或不存在的 workspace 網址**（`/workspaces/<他人id>`、`/workspaces/<隨機uuid>`、`/workspaces/abc`）：一律 404。→ Task 5
4. **繞過畫面直接寫入封存的 workspace**：server action 和 DB 都要拒絕。→ Task 2、Task 6
5. **還沒點驗證信就嘗試登入**：顯示「請先完成信箱驗證」，並提供重新寄送驗證信。→ Task 4

---

## 檔案結構

```
.github/dependabot.yml
supabase/config.toml                         # supabase init 產生後修改
supabase/templates/confirmation.html         # 日文驗證信
supabase/templates/recovery.html             # 日文密碼重設信
supabase/migrations/20261205000001_profiles.sql
supabase/migrations/20261205000002_workspaces.sql
src/messages/ja.ts                           # 所有畫面文字
src/lib/supabase/server.ts                   # createClient()（server components / actions）
src/lib/supabase/browser.ts                  # createBrowserClient()（client components）
src/lib/supabase/admin.ts                    # createAdminClient()（service role，只在 server 用）
src/lib/supabase/session.ts                  # updateSession(request)，給 proxy/middleware 用
src/lib/supabase/database.types.ts           # supabase gen types 產生
src/proxy.ts                                 # Next ≥16 用 proxy.ts；若是 15 則為 src/middleware.ts
src/lib/auth/require-user.ts
src/lib/auth/schemas.ts
src/lib/auth/actions.ts
src/lib/workspaces/landing.ts                # 純函式：決定登入後要去哪
src/lib/workspaces/schemas.ts
src/lib/workspaces/queries.ts
src/lib/workspaces/actions.ts
src/lib/profile/schemas.ts
src/lib/profile/actions.ts
src/app/page.tsx                             # 登入後導向
src/app/(auth)/login/page.tsx
src/app/(auth)/signup/page.tsx
src/app/(auth)/reset-password/page.tsx       # 輸入 Email 寄送連結
src/app/(auth)/reset-password/update/page.tsx# 設定新密碼
src/app/auth/confirm/route.ts                # Email 驗證、密碼重設連結（token_hash）
src/app/auth/callback/route.ts               # Google OAuth（code exchange）
src/app/auth/error/page.tsx
src/app/(app)/layout.tsx                                # 登入後共用外框：頂部橫條（App 名稱＋個人選單）
src/app/(app)/workspaces/new/page.tsx
src/app/(app)/workspaces/[workspaceId]/layout.tsx       # 左側導覽＋封存橫幅
src/app/(app)/workspaces/[workspaceId]/page.tsx         # 首頁：提醒（本計畫先放空白狀態）
src/app/(app)/workspaces/[workspaceId]/applications/page.tsx # 應募列表（本計畫先放空白狀態）
src/app/(app)/workspaces/[workspaceId]/calendar/page.tsx # 行事曆（本計畫先放空白狀態）
src/app/(app)/workspaces/[workspaceId]/settings/page.tsx
src/app/(app)/settings/page.tsx
src/components/app-shell/sidebar.tsx
src/components/app-shell/workspace-switcher.tsx
src/components/app-shell/user-menu.tsx
src/components/confirm-delete-form.tsx       # 輸入確認文字才能按刪除
```

---

### Task 1: 專案骨架

**Files:**
- Create: 整個 Next.js 專案、`supabase/`、`.github/dependabot.yml`、`src/messages/ja.ts`、`.env.example`
- Modify: `supabase/config.toml`

**Interfaces:**
- Produces: `pnpm dev`；`ja` 物件（`import { ja } from '@/messages/ja'`），之後各 task 往裡面加文字。

- [ ] **Step 1: 初始化 git 與 Next.js**

```bash
git init
pnpm create next-app@latest . --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-pnpm
pnpm add @supabase/ssr @supabase/supabase-js zod
pnpm add -D supabase
```

若目錄不是空的導致 create-next-app 拒絕，先把 `project.md`、`phase_1.md`、`docs/` 暫時移出，完成後移回。

- [ ] **Step 2: 初始化本機 Supabase 並修改 `supabase/config.toml`**

```bash
pnpm exec supabase init
```

在 `config.toml` 設定：
- `[auth] site_url = "http://localhost:3000"`，`additional_redirect_urls = ["http://localhost:3000/auth/callback", "http://localhost:3000/auth/confirm"]`
- `[auth.email] enable_confirmations = true`，`otp_expiry = 3600`（重設與驗證連結 1 小時）
- `[auth.external.google] enabled = true`，`client_id = "env(SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID)"`，`secret = "env(SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET)"`
- `[auth.rate_limit]` 維持預設；在檔案裡註解寫明正式環境的頻率限制在 Supabase dashboard 設定。
- `[auth.email.template.confirmation]` 與 `[auth.email.template.recovery]` 指到 `supabase/templates/*.html`（內容用日文）。確認連結為 `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`，重設連結為 `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password/update`。

- [ ] **Step 3: 啟動本機 Supabase 並建立 `.env.local`**

```bash
pnpm exec supabase start
pnpm exec supabase status -o env
```

把輸出的 API URL、anon key、service role key 寫進 `.env.local`：`NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_ANON_KEY`、`SUPABASE_SERVICE_ROLE_KEY`。`.env.example` 列出相同的鍵（值留空）加上兩個 Google 變數。確認 `.env.local` 在 `.gitignore` 裡。

- [ ] **Step 4: 建立 `src/messages/ja.ts` 與 Dependabot**

`ja.ts` 先只有 `export const ja = { appName: '転職管理' } as const`。
`.github/dependabot.yml`：`package-ecosystem: npm`，`directory: /`，`schedule.interval: weekly`，加一個 `groups.next-react`，patterns `next`、`react`、`react-dom`。

- [ ] **Step 5: 確認能啟動**

Run: `pnpm dev`
Expected: `http://localhost:3000` 能打開；`http://127.0.0.1:54323`（Supabase Studio）能打開。

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: scaffold Next.js app with local Supabase"
```

---

### Task 2: 資料庫 schema 與 RLS（profiles、workspaces、status_options）

**Files:**
- Create: `supabase/migrations/20261205000001_profiles.sql`、`supabase/migrations/20261205000002_workspaces.sql`、`src/lib/supabase/database.types.ts`

**Interfaces:**
- Produces（之後所有 task 依賴這些名稱）：
  - `public.profiles(user_id uuid pk → auth.users on delete cascade, display_name text not null default '', notify_email text not null, timezone text not null default 'Asia/Tokyo', digest_enabled boolean not null default true, digest_time time not null default '20:00', created_at timestamptz not null default now())`
  - trigger `on_auth_user_created`：`auth.users` 新增時建立 profile，`notify_email = new.email`，`display_name` 取 `raw_user_meta_data->>'full_name'`，沒有則為 email `@` 前面的部分。
  - `public.workspaces(id uuid pk default gen_random_uuid(), owner_id uuid not null → auth.users on delete cascade, name text not null check (length(btrim(name)) between 1 and 100), started_on date not null default (now() at time zone 'Asia/Tokyo')::date, note text not null default '', archived_at timestamptz, created_at timestamptz not null default now())`，index `(owner_id, created_at desc)`。
  - `public.status_options(id uuid pk default gen_random_uuid(), workspace_id uuid not null → workspaces on delete cascade, label text not null, stage smallint null check (stage between 0 and 4), color text not null, sort_order int not null)`，unique `(workspace_id, label)`。在欄位加 `comment`：`stage is null` 代表「沿用前一個進捗的階段」，改成這個選項時不更新應募的 stage。
  - SQL 函式 `public.is_workspace_owner(ws uuid) returns boolean` 與 `public.is_workspace_writable(ws uuid) returns boolean`（owner 且 `archived_at is null`），`security definer`、`stable`、`set search_path = ''`。之後子資料表的 RLS 都用這兩個函式。
  - RPC `public.create_workspace(p_name text, p_started_on date, p_note text) returns uuid`（`security invoker`）：在同一個交易裡建立 workspace（owner = `auth.uid()`）並插入 12 個預設進捗選項。

- [ ] **Step 1: 寫兩個 migration**

RLS 規則：
- `profiles`：select／update 限 `user_id = auth.uid()`；不開 insert／delete policy。
- `workspaces`：select／delete 限 `owner_id = auth.uid()`；insert 限 `owner_id = auth.uid()` 且 `archived_at is null`；update 限 `owner_id = auth.uid()`。
- `status_options`：select 用 `is_workspace_owner(workspace_id)`；insert／update／delete 用 `is_workspace_writable(workspace_id)`。
- trigger `workspaces_guard`（before update）：`owner_id` 有變就 `raise exception`；當 `old.archived_at is not null` 且 `name`、`started_on`、`note` 任一有變，`raise exception 'workspace is archived'`。這樣「取消封存」能過，封存中的其他修改不行。

預設選項（label、stage、color、sort_order）：

| label | stage | color | sort_order |
|---|---|---|---|
| 未応募 | 0 | gray | 10 |
| 書類審査中 | 1 | blue | 20 |
| 書類審査不合格 | 1 | red | 30 |
| 一次面接 | 2 | purple | 40 |
| 二次面接 | 2 | purple | 50 |
| 面接不合格 | 2 | red | 60 |
| 最終面接 | 3 | orange | 70 |
| 最終面接不合格 | 3 | red | 80 |
| 内定 | 4 | green | 90 |
| 内定承諾 | 4 | green | 100 |
| 内定辞退 | 4 | gray | 110 |
| 選考辞退 | null | gray | 120 |

color 存 Tailwind 色名，之後列表標籤用。

- [ ] **Step 2: 套用 migration 並產生型別**

```bash
pnpm exec supabase db reset
pnpm exec supabase gen types typescript --local > src/lib/supabase/database.types.ts
```

Expected: `db reset` 沒有錯誤；型別檔內含 `workspaces`、`status_options`、`profiles`、`create_workspace`。

- [ ] **Step 3: Commit**

```bash
git add supabase src/lib/supabase/database.types.ts
git commit -m "feat(db): profiles, workspaces, status_options with RLS and archive guard"
```

---

### Task 3: Supabase client、session 更新、驗證連結處理

**Files:**
- Create: `src/lib/supabase/{server,browser,admin,session}.ts`、`src/proxy.ts`、`src/lib/auth/require-user.ts`、`src/app/auth/confirm/route.ts`、`src/app/auth/callback/route.ts`、`src/app/auth/error/page.tsx`

**Interfaces:**
- Consumes: `database.types.ts`（Task 2）
- Produces:
  - `createClient(): Promise<SupabaseClient<Database>>`（server.ts，用 cookies）
  - `createBrowserClient()`（browser.ts）
  - `createAdminClient(): SupabaseClient<Database>`（admin.ts，檔案開頭 `import 'server-only'`）
  - `requireUser(): Promise<{ supabase: SupabaseClient<Database>; user: User }>`：沒有登入就 `redirect('/login')`。一律用 `supabase.auth.getUser()`，不用 `getSession()`。
  - 公開路徑（不需登入）：`/login`、`/signup`、`/reset-password`、`/auth/*`。其他路徑沒登入時 proxy 導向 `/login`。

- [ ] **Step 1: 實作**

- `auth/confirm/route.ts`（GET）：讀 `token_hash`、`type`（只接受 `email`、`recovery`）、`next`（只接受以 `/` 開頭且不是 `//` 開頭的值，否則用 `/`，防止被導到外部網站），呼叫 `supabase.auth.verifyOtp({ type, token_hash })`；成功 redirect 到 `next`，失敗或參數缺少 redirect 到 `/auth/error`。
- `auth/error/page.tsx`：顯示 `ja.auth.linkInvalid`，並有連到 `/login` 與 `/reset-password` 的連結。
- `auth/callback/route.ts`（GET）：讀 `code`，`exchangeCodeForSession(code)`，成功 redirect `/`，失敗 `/auth/error`。
- `session.ts` 照 `@supabase/ssr` 官方的 cookie 更新寫法；proxy 只負責更新 session 與未登入導向，不做權限判斷。

- [ ] **Step 2: 確認**

Run: `pnpm exec tsc --noEmit && pnpm lint`
Expected: 沒有錯誤。在瀏覽器打開 `/auth/confirm?token_hash=nope&type=email` 會到錯誤頁；沒登入打開 `/settings` 會被導到 `/login`。

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(auth): supabase clients, session proxy, confirm/callback routes"
```

---

### Task 4: 註冊、登入、登出、密碼重設、Google 登入

**Files:**
- Create: `src/lib/auth/schemas.ts`、`src/lib/auth/actions.ts`、`src/app/(auth)/{login,signup,reset-password,reset-password/update}/page.tsx`
- Modify: `src/messages/ja.ts`

**Interfaces:**
- Consumes: `createClient`（Task 3）
- Produces:
  - server actions（皆回傳 `{ ok: true } | { ok: false; error: string }`，`error` 為 `ja` 裡的訊息）：`signUp(formData)`、`signIn(formData)`、`signOut()`、`requestPasswordReset(formData)`、`updatePassword(formData)`、`resendVerification(formData)`、`signInWithGoogle()`（取得 OAuth URL 後 redirect，`redirectTo` = `${origin}/auth/callback`）
  - `signInSchema`、`signUpSchema`（email；password 至少 8 字）、`resetRequestSchema`、`newPasswordSchema`（password＋確認一致）

- [ ] **Step 1: 實作 schemas、actions 與頁面**

- `signUp` 的 `emailRedirectTo` 指向 `/auth/confirm`。已存在的 email 會拿到沒有 identities 的 user，一律當成功處理，顯示 `ja.auth.checkInbox`。
- `signIn` 遇到 `error.code === 'email_not_confirmed'` 回傳 `ja.auth.emailNotConfirmed`，畫面顯示「重新寄送驗證信」按鈕（呼叫 `resendVerification`）；遇到 `over_request_rate_limit` 回傳 `ja.auth.rateLimited`；其他錯誤一律回傳 `ja.auth.invalidCredentials`（不區分帳號不存在或密碼錯誤）。
- `requestPasswordReset`：不論 email 是否存在都回傳成功，顯示 `ja.auth.resetSent`。
- 登入成功後 redirect `/`（由 Task 5 的 landing 決定去哪）。
- 登入頁有「Googleでログイン」按鈕。

- [ ] **Step 2: 確認**

Run: `pnpm exec tsc --noEmit && pnpm lint`
Expected: 沒有錯誤。在瀏覽器走一遍：註冊 → 到 Mailpit（`http://127.0.0.1:54324`）點驗證信 → 登入 → 登出；忘記密碼 → 點重設信 → 設新密碼 → 用新密碼登入。

- [ ] **Step 3: Google 登入（需要 OAuth client）**

在 Google Cloud Console 建立 OAuth client（redirect URI：`http://127.0.0.1:54321/auth/v1/callback`），把 ID／secret 填進 `.env.local` 後 `pnpm exec supabase stop && pnpm exec supabase start`。按「Googleでログイン」→ 能登入，`profiles.display_name` 為 Google 帳號名稱。若還沒有 OAuth client，記錄為未完成項目，不阻擋後續 task。

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat(auth): signup with verification, login, logout, password reset, Google"
```

---

### Task 5: 建立 workspace、登入後導向、App 外框與切換

**Files:**
- Create: `src/lib/workspaces/{landing,schemas,queries,actions}.ts`、`src/app/page.tsx`、`src/app/(app)/layout.tsx`、`src/app/(app)/workspaces/new/page.tsx`、`src/app/(app)/workspaces/[workspaceId]/{layout,page}.tsx`、`src/app/(app)/workspaces/[workspaceId]/calendar/page.tsx`、`src/components/app-shell/{sidebar,workspace-switcher,user-menu}.tsx`

**Interfaces:**
- Consumes: `requireUser`（Task 3）、RPC `create_workspace`（Task 2）、`signOut`（Task 4）
- Produces:
  - `type WorkspaceSummary = { id: string; name: string; archivedAt: string | null; createdAt: string }`
  - `pickLandingPath(workspaces: WorkspaceSummary[]): string`（landing.ts）：未封存中 `createdAt` 最新的那一個的 `/workspaces/{id}`；沒有未封存的就回傳 `/workspaces/new`。不能依賴陣列順序。
  - `listWorkspaces(): Promise<WorkspaceSummary[]>`
  - `getOwnedWorkspace(id: string): Promise<Workspace>`：id 不是 uuid、不存在、或不是自己的，一律 `notFound()`。
  - `workspaceInputSchema`：`name`（trim 後 1–100 字）、`startedOn`（`YYYY-MM-DD`）、`note`（最多 2000 字，預設 `''`）
  - server action `createWorkspace(formData)`：驗證 → `rpc('create_workspace')` → redirect `/workspaces/{id}`

- [ ] **Step 1: 實作**

- `app/page.tsx`：`requireUser()` → `listWorkspaces()` → `redirect(pickLandingPath(...))`。
- `workspaces/new/page.tsx`：開始日預設為今天（Asia/Tokyo）。
- `(app)/layout.tsx`：`/settings`、`/workspaces/new` 和 workspace 內頁面共用的頂部橫條，左邊 App 名稱連回首頁，右邊個人選單有「個人設定」和「ログアウト」。
- `workspaces/[workspaceId]/layout.tsx`：`getOwnedWorkspace()`；左側導覽有 workspace 下拉選單、「ホーム」「応募一覧」「カレンダー」「ワークスペース設定」。封存時在內容區頂端顯示 `ja.workspace.archivedBanner`。
- 下拉選單分兩組：未封存的在上面，封存的在 `ja.workspace.archivedGroup` 底下；最下面有「＋ 新しいワークスペース」連到 `/workspaces/new`。
- 首頁、應募列表頁與行事曆頁本計畫只顯示空白狀態文字（`ja.placeholder.comingSoon`）。

- [ ] **Step 2: 確認**

Run: `pnpm exec tsc --noEmit && pnpm lint`
Expected: 沒有錯誤。新帳號登入會到 `/workspaces/new`；建立後進到 `/workspaces/{id}`；打開 `/workspaces/abc` 和 `/workspaces/00000000-0000-0000-0000-000000000000` 都是 404。

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(workspace): create, landing redirect, app shell and switcher"
```

---

### Task 6: Workspace 設定：編輯、封存、取消封存、刪除

**Files:**
- Create: `src/app/(app)/workspaces/[workspaceId]/settings/page.tsx`、`src/components/confirm-delete-form.tsx`
- Modify: `src/lib/workspaces/actions.ts`、`src/messages/ja.ts`

**Interfaces:**
- Consumes: `getOwnedWorkspace`、`workspaceInputSchema`（Task 5）
- Produces:
  - server actions：`updateWorkspace(id, formData)`、`archiveWorkspace(id)`、`unarchiveWorkspace(id)`、`deleteWorkspace(id, confirmation: string)`，皆回傳 `{ ok: true } | { ok: false; error: string }`。
  - `assertWritable(ws: Workspace): void`：封存中則 throw，訊息為 `ja.workspace.archivedReadOnly`。之後所有會寫入 workspace 子資料的 action 都要先呼叫它。
  - `<ConfirmDeleteForm expected: string; action; label />`：輸入值與 `expected` 完全相同（不 trim、區分全形半形）才能按下刪除。

- [ ] **Step 1: 實作**

- 每個 action 開頭：`requireUser()` → `getOwnedWorkspace(id)` →（除了 unarchive、delete）`assertWritable(ws)`。DB 的 trigger 是第二道防線。成功後 `revalidatePath('/workspaces/' + id, 'layout')`。
- `deleteWorkspace` 在 server 端再比對一次 `confirmation === ws.name`，成功後 redirect `/`。
- 封存中的 workspace：設定表單 disabled，只顯示「取消封存」和「刪除」。封存的 workspace 也可以直接刪除。

- [ ] **Step 2: 確認**

Run: `pnpm exec tsc --noEmit && pnpm lint`
Expected: 沒有錯誤。在瀏覽器確認：改名後下拉選單更新；封存後表單 disabled、出現在封存群組；取消封存後可再編輯；刪除要輸入完全相同的名稱。

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(workspace): settings page with edit, archive, unarchive, delete"
```

---

### Task 7: 個人設定與刪除帳號

**Files:**
- Create: `src/lib/profile/{schemas,actions}.ts`、`src/app/(app)/settings/page.tsx`
- Modify: `src/components/app-shell/user-menu.tsx`、`src/messages/ja.ts`

**Interfaces:**
- Consumes: `requireUser`、`createAdminClient`（Task 3）、`ConfirmDeleteForm`（Task 6）
- Produces:
  - `profileSchema`：`displayName`（trim 後 0–50 字）、`notifyEmail`（email）、`timezone`（必須在 `Intl.supportedValuesOf('timeZone')` 裡）、`digestEnabled`（boolean）、`digestTime`（`HH:MM`，分鐘為 5 的倍數，配合每 5 分鐘一次的掃描）
  - `ACCOUNT_DELETE_CONFIRMATION = '削除する'`
  - server actions：`updateProfile(formData)`、`deleteAccount(confirmation: string)`

- [ ] **Step 1: 實作**

- 設定頁欄位：顯示名稱、提醒用 Email、時區（下拉選單）、彙整信開關、寄送時間（`<input type="time" step="300">`）、刪除帳號區塊。
- 右上個人選單顯示 `display_name`。
- `deleteAccount`：`requireUser()` → 比對確認文字 → `createAdminClient().auth.admin.deleteUser(user.id)`（DB 的 cascade 刪除其餘資料）→ `signOut()` → redirect `/login`。

- [ ] **Step 2: 確認**

Run: `pnpm exec tsc --noEmit && pnpm lint`
Expected: 沒有錯誤。在瀏覽器確認：新帳號預設值為登入 Email、`Asia/Tokyo`、彙整信開啟、`20:00`；修改後重新整理仍保留；刪除帳號後回到 `/login`，用原帳密無法登入，Studio 裡該使用者的 profiles、workspaces、status_options 都已消失。

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(profile): personal settings and account deletion"
```
