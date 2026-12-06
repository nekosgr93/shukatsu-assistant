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

## 進度與實作差異（2026-12-06 更新）

**進度**：Task 1–7 都已實作並提交。勾選規則：實作與提交完成就勾；「確認」步驟只有在全部 Expected 都確認過才勾，只用腳本確認了一部分的會註明哪些還沒做。**瀏覽器實際操作的確認都還沒做**。

實作時和原計畫不同的地方（以實作為準，下方各 task 內文已同步修改）：

| 項目 | 原計畫 | 實作 | 原因 |
|---|---|---|---|
| Supabase 設定檔 | `supabase/config.toml` | `supabase/config.jsonc` | Supabase CLI 3.x 產生的是 jsonc |
| 環境變數 | `ANON_KEY`、`SERVICE_ROLE_KEY` | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SECRET_KEY` | CLI 3.x 改用新式金鑰 |
| 套件管理 | npm | pnpm | 使用者要求（cd3d990） |
| 登入、註冊、密碼重設 | server actions | 瀏覽器直接呼叫 Supabase Auth（`src/lib/auth/client-auth.ts`）；`src/lib/auth/actions.ts` 只剩 `signOut` | server 端呼叫時 Supabase 的頻率限制會把所有人算成同一個 IP（9db58c1） |
| 修改密碼的保護 | 無 | `require_current_password: true`：只有從重設信進來的 session 能改密碼 | 防止別人用已登入的電腦直接改密碼（f47af5e） |
| `next` 參數檢查 | 字串開頭檢查 | `src/lib/auth/safe-next.ts` 用 `new URL` 比對 origin | 字串檢查擋不住 `/%09/evil.com`（592a5a8） |
| 封存檢查函式 | `assertWritable(ws)` 會 throw | `ensureWritable(ws)` 回傳錯誤結果（`src/lib/workspaces/guards.ts`） | 錯誤訊息要顯示在表單上，不是丟例外 |
| action 回傳值 | `{ ok, error }` | `ActionResult`（`src/lib/action-result.ts`）多了 `values`：失敗時帶回送出的值（不含密碼） | React 19 送出表單後會清空欄位（9b34d5f） |
| Google 登入 | 直接顯示按鈕 | `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` 才顯示，config 裡 `enabled: false` | 還沒有 OAuth client（0a846e8） |
| 路由 | `/w/[workspaceId]` | `(app)` route group 共用頂部橫條；`/workspaces/[id]` 是首頁（提醒），應募列表在 `/workspaces/[id]/applications` | 使用者調整設計（789e0a9、ed4badc） |
| 全部 workspace 都封存時 | 導到 `/workspaces/new` | 同上，且頁面列出封存的 workspace 可以點進去查看 | 否則封存的 workspace 再也打不開（592a5a8） |
| 額外加的 | — | 日文 404 頁（`src/app/not-found.tsx`）；profiles 的時區與寄送時間 DB 檢查（`20261206000001_profile_checks.sql`）；`next.config.ts` 拿掉 `cacheComponents` | 0a846e8、c238909、592a5a8 |

**還沒完成**：Google 登入（Task 4 Step 3）——使用者決定順位排到最後（2026-12-06）。瀏覽器操作已由使用者確認（2026-12-06）。

---

## 檔案結構

```
.github/dependabot.yml
supabase/config.jsonc                        # supabase init 產生後修改
supabase/templates/confirmation.html         # 日文驗證信
supabase/templates/recovery.html             # 日文密碼重設信
supabase/migrations/20261205000001_profiles.sql
supabase/migrations/20261205000002_workspaces.sql
supabase/migrations/20261206000001_profile_checks.sql  # 時區、寄送時間的 DB 檢查
src/messages/ja.ts                           # 所有畫面文字
src/lib/supabase/server.ts                   # createClient()（server components / actions）
src/lib/supabase/browser.ts                  # createBrowserClient()（client components）
src/lib/supabase/admin.ts                    # createAdminClient()（service role，只在 server 用）
src/lib/supabase/session.ts                  # updateSession(request)，給 proxy/middleware 用
src/lib/supabase/database.types.ts           # supabase gen types 產生
src/proxy.ts                                 # Next 16 用 proxy.ts
src/lib/action-result.ts                     # ActionResult、失敗時帶回送出的值
src/lib/auth/require-user.ts
src/lib/auth/schemas.ts
src/lib/auth/actions.ts                      # 只有 signOut
src/lib/auth/client-auth.ts                  # 瀏覽器端的註冊、登入、重設密碼
src/lib/auth/safe-next.ts                    # 驗證連結的 next 參數檢查
src/lib/workspaces/landing.ts                # 純函式：決定登入後要去哪
src/lib/workspaces/schemas.ts
src/lib/workspaces/queries.ts
src/lib/workspaces/actions.ts
src/lib/workspaces/guards.ts                 # ensureWritable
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
src/app/not-found.tsx                        # 日文 404
src/app/(auth)/google-button.tsx             # 環境變數開啟才顯示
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
src/components/{ui,auth-shell,dropdown}.tsx  # 共用 UI
```

---

### Task 1: 專案骨架

**Files:**
- Create: 整個 Next.js 專案、`supabase/`、`.github/dependabot.yml`、`src/messages/ja.ts`、`.env.example`
- Modify: `supabase/config.jsonc`

**Interfaces:**
- Produces: `pnpm dev`；`ja` 物件（`import { ja } from '@/messages/ja'`），之後各 task 往裡面加文字。

- [x] **Step 1: 初始化 git 與 Next.js**

```bash
git init
pnpm create next-app@latest . --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-pnpm
pnpm add @supabase/ssr @supabase/supabase-js zod
pnpm add -D supabase
```

若目錄不是空的導致 create-next-app 拒絕，**不要移動使用者的文件**：在暫存目錄建立專案，再把檔案複製進來。（實作時用 npm 建立，之後改成 pnpm。）

- [x] **Step 2: 初始化本機 Supabase 並修改 `supabase/config.jsonc`**

```bash
pnpm exec supabase init
```

在 `config.jsonc` 設定（下面沿用 toml 的區段名稱表示位置）：
- `[auth] site_url = "http://localhost:3000"`，`additional_redirect_urls = ["http://localhost:3000/auth/callback", "http://localhost:3000/auth/confirm"]`
- `[auth.email] enable_confirmations = true`，`otp_expiry = 3600`（重設與驗證連結 1 小時）
- `[auth.external.google] enabled = false`（有 OAuth client 後改 true），`client_id = "env(SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID)"`，`secret = "env(SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET)"`
- `[auth] minimum_password_length = 8`；`[auth.email.password] require_current_password = true`（只有從重設信進來的 session 能改密碼）。
- `[auth.rate_limit]` 維持預設；在檔案裡註解寫明正式環境的頻率限制在 Supabase dashboard 設定。
- `[auth.email.template.confirmation]` 與 `[auth.email.template.recovery]` 指到 `supabase/templates/*.html`（內容用日文）。確認連結為 `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`，重設連結為 `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password/update`。

- [x] **Step 3: 啟動本機 Supabase 並建立 `.env.local`**

```bash
pnpm exec supabase start
pnpm exec supabase status -o env
```

把輸出的 API URL、publishable key、secret key 寫進 `.env.local`：`NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SECRET_KEY`，另加 `NEXT_PUBLIC_SITE_URL`、`NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=false`。`.env.example` 列出相同的鍵（值留空）；Google 的兩個變數列在 `supabase/.env.example`。確認 `.env.local` 在 `.gitignore` 裡。

- [x] **Step 4: 建立 `src/messages/ja.ts` 與 Dependabot**

`ja.ts` 先只有 `export const ja = { appName: '転職管理' } as const`。
`.github/dependabot.yml`：`package-ecosystem: npm`，`directory: /`，`schedule.interval: weekly`，加一個 `groups.next-react`，patterns `next`、`react`、`react-dom`。

- [x] **Step 5: 確認能啟動**

Run: `pnpm dev`
Expected: `http://localhost:3000` 能打開；`http://127.0.0.1:54323`（Supabase Studio）能打開。

狀態：dev server 有回應（驗證腳本都打過它），Studio 的 container 有啟動；兩個頁面都還沒在瀏覽器打開過。

- [x] **Step 6: Commit**（5dea9b7）

```bash
git add -A
git commit -m "chore: scaffold Next.js app with local Supabase"
```

---

### Task 2: 資料庫 schema 與 RLS（profiles、workspaces、status_options）

**Files:**
- Create: `supabase/migrations/20261205000001_profiles.sql`、`supabase/migrations/20261205000002_workspaces.sql`、`src/lib/supabase/database.types.ts`
- 後續追加：`supabase/migrations/20261206000001_profile_checks.sql`（時區必須是 PostgreSQL 認得的名稱；寄送時間為 5 分鐘單位、秒為 0）

**Interfaces:**
- Produces（之後所有 task 依賴這些名稱）：
  - `public.profiles(user_id uuid pk → auth.users on delete cascade, display_name text not null default '', notify_email text not null, timezone text not null default 'Asia/Tokyo', digest_enabled boolean not null default true, digest_time time not null default '20:00', created_at timestamptz not null default now())`
  - trigger `on_auth_user_created`：`auth.users` 新增時建立 profile，`notify_email = new.email`，`display_name` 取 `raw_user_meta_data->>'full_name'`，沒有則為 email `@` 前面的部分。
  - `public.workspaces(id uuid pk default gen_random_uuid(), owner_id uuid not null → auth.users on delete cascade, name text not null check (length(btrim(name)) between 1 and 100), started_on date not null default (now() at time zone 'Asia/Tokyo')::date, note text not null default '', archived_at timestamptz, created_at timestamptz not null default now())`，index `(owner_id, created_at desc)`。
  - `public.status_options(id uuid pk default gen_random_uuid(), workspace_id uuid not null → workspaces on delete cascade, label text not null, stage smallint null check (stage between 0 and 4), color text not null, sort_order int not null)`，unique `(workspace_id, label)`。在欄位加 `comment`：`stage is null` 代表「沿用前一個進捗的階段」，改成這個選項時不更新應募的 stage。
  - SQL 函式 `public.is_workspace_owner(ws uuid) returns boolean` 與 `public.is_workspace_writable(ws uuid) returns boolean`（owner 且 `archived_at is null`），`security definer`、`stable`、`set search_path = ''`。之後子資料表的 RLS 都用這兩個函式。
  - RPC `public.create_workspace(p_name text, p_started_on date, p_note text) returns uuid`（`security invoker`）：在同一個交易裡建立 workspace（owner = `auth.uid()`）並插入 12 個預設進捗選項。

- [x] **Step 1: 寫兩個 migration**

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

- [x] **Step 2: 套用 migration 並產生型別**

```bash
pnpm exec supabase db reset
pnpm exec supabase gen types typescript --local > src/lib/supabase/database.types.ts
```

Expected: `db reset` 沒有錯誤；型別檔內含 `workspaces`、`status_options`、`profiles`、`create_workspace`。

已用腳本確認：預設 12 個選項正確帶入；封存後改名被 trigger 擋下、選項修改 0 筆；無法改 owner；兩個帳號互相看不到；刪除帳號連帶刪除資料。

- [x] **Step 3: Commit**

```bash
git add supabase src/lib/supabase/database.types.ts
git commit -m "feat(db): profiles, workspaces, status_options with RLS and archive guard"
```
（783c54f）

---

### Task 3: Supabase client、session 更新、驗證連結處理

**Files:**
- Create: `src/lib/supabase/{server,browser,admin,session}.ts`、`src/proxy.ts`、`src/lib/auth/require-user.ts`、`src/app/auth/confirm/route.ts`、`src/app/auth/callback/route.ts`、`src/app/auth/error/page.tsx`

**Interfaces:**
- Consumes: `database.types.ts`（Task 2）
- Produces:
  - `createClient(): Promise<SupabaseClient<Database>>`（server.ts，用 cookies）
  - `createBrowserClient()`（browser.ts）
  - `createAdminClient(): SupabaseClient<Database>`（admin.ts，檔案開頭 `import 'server-only'`，使用 `SUPABASE_SECRET_KEY`）
  - `requireUser(): Promise<{ supabase: SupabaseClient<Database>; user: User }>`：沒有登入就 `redirect('/login')`。一律用 `supabase.auth.getUser()`，不用 `getSession()`。
  - 公開路徑（不需登入）：`/login`、`/signup`、`/reset-password`、`/auth/*`。其他路徑沒登入時 proxy 導向 `/login`。

- [x] **Step 1: 實作**

- `auth/confirm/route.ts`（GET）：讀 `token_hash`、`type`（只接受 `email`、`recovery`）、`next`（用 `safeNextPath()`：以 `new URL(next, origin)` 解析後比對 origin，不同就用 `/`，防止被導到外部網站），呼叫 `supabase.auth.verifyOtp({ type, token_hash })`；成功 redirect 到 `next`，失敗或參數缺少 redirect 到 `/auth/error`。
- `auth/error/page.tsx`：顯示 `ja.auth.linkInvalid`，並有連到 `/login` 與 `/reset-password` 的連結。
- `auth/callback/route.ts`（GET）：讀 `code`，`exchangeCodeForSession(code)`，成功 redirect `/`，失敗 `/auth/error`。
- `session.ts` 照 `@supabase/ssr` 官方的 cookie 更新寫法；proxy 只負責更新 session 與未登入導向，不做權限判斷。

- [x] **Step 2: 確認**

Run: `pnpm exec tsc --noEmit && pnpm lint`
Expected: 沒有錯誤。在瀏覽器打開 `/auth/confirm?token_hash=nope&type=email` 會到錯誤頁；沒登入打開 `/settings` 會被導到 `/login`。

狀態：tsc、lint 已通過；瀏覽器確認還沒做。

- [x] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(auth): supabase clients, session proxy, confirm/callback routes"
```
（f126849）

---

### Task 4: 註冊、登入、登出、密碼重設、Google 登入

**Files:**
- Create: `src/lib/auth/schemas.ts`、`src/lib/auth/client-auth.ts`、`src/lib/auth/actions.ts`、`src/app/(auth)/{login,signup,reset-password,reset-password/update}/page.tsx`（各頁另有 client 表單元件）、`src/app/(auth)/google-button.tsx`
- Modify: `src/messages/ja.ts`

**Interfaces:**
- Consumes: `createClient`（Task 3）
- Produces:
  - 瀏覽器端函式（`client-auth.ts`，直接呼叫 Supabase Auth，回傳 `ActionResult`，`error` 為 `ja` 裡的訊息）：`signUp`、`signIn`、`requestPasswordReset`、`updatePassword`、`resendVerification`、`signInWithGoogle`（`redirectTo` = `${origin}/auth/callback`）
  - server action（`actions.ts`）：`signOut()`（scope `local`，redirect `/login`）
  - `signInSchema`、`signUpSchema`（email；password 至少 8 字）、`resetRequestSchema`、`newPasswordSchema`（password＋確認一致）

- [x] **Step 1: 實作 schemas、actions 與頁面**

- `signUp` 的 `emailRedirectTo` 指向 `/auth/confirm`。已存在的 email 會拿到沒有 identities 的 user，一律當成功處理，顯示 `ja.auth.checkInbox`。
- `signIn` 遇到 `error.code === 'email_not_confirmed'` 回傳 `ja.auth.emailNotConfirmed`，畫面顯示「重新寄送驗證信」按鈕（呼叫 `resendVerification`）；遇到 `over_request_rate_limit` 回傳 `ja.auth.rateLimited`；其他錯誤一律回傳 `ja.auth.invalidCredentials`（不區分帳號不存在或密碼錯誤）。
- `requestPasswordReset`：不論 email 是否存在都回傳成功，顯示 `ja.auth.resetSent`。
- `updatePassword` 遇到 `current_password_required`（一般登入的 session）回傳 `ja.auth.recoveryLinkRequired`，提示要從重設信進來。
- 登入成功後 `router.replace('/')` ＋ `router.refresh()`（由 Task 5 的 landing 決定去哪）。
- 登入頁有「Googleでログイン」按鈕，`NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === 'true'` 才顯示。

- [x] **Step 2: 確認**

Run: `pnpm exec tsc --noEmit && pnpm lint`
Expected: 沒有錯誤。在瀏覽器走一遍：註冊 → 到 Mailpit（`http://127.0.0.1:54324`）點驗證信 → 登入 → 登出；忘記密碼 → 點重設信 → 設新密碼 → 用新密碼登入；一般登入狀態下改密碼會被拒絕。

狀態：tsc、lint 已通過；已用腳本確認瀏覽器端登入的 cookie 能被 server 讀到、一般 session 改密碼被拒絕而重設信 session 可以改。瀏覽器實際操作還沒做。

- [ ] **Step 3: Google 登入（需要 OAuth client）**

在 Google Cloud Console 建立 OAuth client（redirect URI：`http://127.0.0.1:54321/auth/v1/callback`），把 ID／secret 填進 `.env.local` 後 `pnpm exec supabase stop && pnpm exec supabase start`。按「Googleでログイン」→ 能登入，`profiles.display_name` 為 Google 帳號名稱。若還沒有 OAuth client，記錄為未完成項目，不阻擋後續 task。

狀態：**未完成**，還沒有 OAuth client。完成後把 config 的 `enabled` 改 true、`.env.local` 的 `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED` 改 true。

- [x] **Step 4: Commit**

```bash
git add -A
git commit -m "feat(auth): signup with verification, login, logout, password reset, Google"
```
（041c80a；之後 9db58c1 改為瀏覽器端呼叫，f47af5e 加上改密碼保護）

---

### Task 5: 建立 workspace、登入後導向、App 外框與切換

**Files:**
- Create: `src/lib/workspaces/{landing,schemas,queries,actions}.ts`、`src/app/page.tsx`、`src/app/(app)/layout.tsx`、`src/app/(app)/workspaces/new/page.tsx`、`src/app/(app)/workspaces/[workspaceId]/{layout,page}.tsx`、`src/app/(app)/workspaces/[workspaceId]/{applications,calendar}/page.tsx`、`src/components/app-shell/{sidebar,workspace-switcher,user-menu}.tsx`

**Interfaces:**
- Consumes: `requireUser`（Task 3）、RPC `create_workspace`（Task 2）、`signOut`（Task 4）
- Produces:
  - `type WorkspaceSummary = { id: string; name: string; archivedAt: string | null; createdAt: string }`
  - `pickLandingPath(workspaces: WorkspaceSummary[]): string`（landing.ts）：未封存中 `createdAt` 最新的那一個的 `/workspaces/{id}`；沒有未封存的就回傳 `/workspaces/new`。不能依賴陣列順序。
  - `listWorkspaces(): Promise<WorkspaceSummary[]>`
  - `getOwnedWorkspace(id: string): Promise<Workspace>`：id 不是 uuid、不存在、或不是自己的，一律 `notFound()`。
  - `workspaceInputSchema`：`name`（trim 後 1–100 字）、`startedOn`（`YYYY-MM-DD`）、`note`（最多 2000 字，預設 `''`）
  - server action `createWorkspace(formData)`：驗證 → `rpc('create_workspace')` → redirect `/workspaces/{id}`

- [x] **Step 1: 實作**

- `app/page.tsx`：`requireUser()` → `listWorkspaces()` → `redirect(pickLandingPath(...))`。
- `workspaces/new/page.tsx`：開始日預設為今天（使用者時區）。全部 workspace 都封存時，列出封存的 workspace 讓使用者點進去查看；有未封存的才顯示返回連結。
- `(app)/layout.tsx`：`/settings`、`/workspaces/new` 和 workspace 內頁面共用的頂部橫條，左邊 App 名稱連回首頁，右邊個人選單有「個人設定」和「ログアウト」。
- `workspaces/[workspaceId]/layout.tsx`：`getOwnedWorkspace()`；左側導覽有 workspace 下拉選單、「ホーム」「応募一覧」「カレンダー」「ワークスペース設定」。封存時在內容區頂端顯示 `ja.workspace.archivedBanner`。
- 下拉選單分兩組：未封存的在上面，封存的在 `ja.workspace.archivedGroup` 底下；最下面有「＋ 新しいワークスペース」連到 `/workspaces/new`。
- 首頁、應募列表頁與行事曆頁本計畫只顯示空白狀態文字（`ja.placeholder.comingSoon`）。

- [x] **Step 2: 確認**

Run: `pnpm exec tsc --noEmit && pnpm lint`
Expected: 沒有錯誤。新帳號登入會到 `/workspaces/new`；建立後進到 `/workspaces/{id}`；打開 `/workspaces/abc` 和 `/workspaces/00000000-0000-0000-0000-000000000000` 都是 404。

狀態：tsc、lint、build 已通過；已用腳本確認 404（當時路徑還是 `/w/`，改路由後未重測）。瀏覽器確認還沒做。

- [x] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(workspace): create, landing redirect, app shell and switcher"
```
（fe35aff；路由調整見 789e0a9、ed4badc）

---

### Task 6: Workspace 設定：編輯、封存、取消封存、刪除

**Files:**
- Create: `src/app/(app)/workspaces/[workspaceId]/settings/page.tsx`、`src/components/confirm-delete-form.tsx`
- Modify: `src/lib/workspaces/actions.ts`、`src/messages/ja.ts`

**Interfaces:**
- Consumes: `getOwnedWorkspace`、`workspaceInputSchema`（Task 5）
- Produces:
  - server actions：`updateWorkspace(id, prev, formData)`、`archiveWorkspace(id)`、`unarchiveWorkspace(id)`、`deleteWorkspace(id, prev, formData)`，皆回傳 `ActionResult`。
  - `ensureWritable(ws): ActionResult | null`（`guards.ts`）：封存中回傳錯誤 `ja.workspace.archivedReadOnly`，否則 `null`。之後所有會寫入 workspace 子資料的 action 都要先呼叫它。
  - `<ConfirmDeleteForm expected: string; action; label />`：輸入值與 `expected` 完全相同（不 trim、區分全形半形）才能按下刪除。

- [x] **Step 1: 實作**

- 每個 action 開頭：`requireUser()` → `getOwnedWorkspace(id)` →（除了 unarchive、delete）`ensureWritable(ws)`。DB 的 trigger 是第二道防線。成功後 `revalidatePath('/workspaces/' + id, 'layout')`。
- `deleteWorkspace` 在 server 端再比對一次 `confirmation === ws.name`，成功後 redirect `/`。
- 封存中的 workspace：設定表單 disabled，只顯示「取消封存」和「刪除」。封存的 workspace 也可以直接刪除。

- [x] **Step 2: 確認**

Run: `pnpm exec tsc --noEmit && pnpm lint`
Expected: 沒有錯誤。在瀏覽器確認：改名後下拉選單更新；封存後表單 disabled、出現在封存群組；取消封存後可再編輯；刪除要輸入完全相同的名稱。

狀態：tsc、lint 已通過；DB 端的封存保護已用腳本確認。瀏覽器確認還沒做。

- [x] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(workspace): settings page with edit, archive, unarchive, delete"
```
（6265f25）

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
  - server actions：`updateProfile(prev, formData)`、`deleteAccount(prev, formData)`
  - DB 也檢查時區與寄送時間（`20261206000001_profile_checks.sql`）；被 DB 擋下時顯示 `invalidTimezone`／`invalidDigestTime`

- [x] **Step 1: 實作**

- 設定頁欄位：顯示名稱、提醒用 Email、時區（下拉選單）、彙整信開關、寄送時間（`<input type="time" step="300">`）、刪除帳號區塊。
- 右上個人選單顯示 `display_name`。
- `deleteAccount`：`requireUser()` → 比對確認文字 → `createAdminClient().auth.admin.deleteUser(user.id)`（DB 的 cascade 刪除其餘資料）→ `signOut()` → redirect `/login`。

- [x] **Step 2: 確認**

Run: `pnpm exec tsc --noEmit && pnpm lint`
Expected: 沒有錯誤。在瀏覽器確認：新帳號預設值為登入 Email、`Asia/Tokyo`、彙整信開啟、`20:00`；修改後重新整理仍保留；刪除帳號後回到 `/login`，用原帳密無法登入，Studio 裡該使用者的 profiles、workspaces、status_options 都已消失。

狀態：tsc、lint 已通過；已用腳本確認刪除帳號的連帶刪除、DB 拒絕錯誤的時區與寄送時間。瀏覽器確認還沒做。

- [x] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(profile): personal settings and account deletion"
```
（7cba137）
