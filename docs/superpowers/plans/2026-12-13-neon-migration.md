# 遷移到 Neon，登入改為只用 Google：實作計劃

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 移除 Supabase，DB 改用一般的 Postgres（本機 Docker、正式環境 Neon），登入改成只用 Google 的 Better Auth。

**Architecture:** migrations 合併成一個不依賴 Supabase 的起點，用 dbmate 套用。`auth.uid()` / `authenticated` 換成自己的 `app.current_user_id()` / `app_user`，`withUser` 的 RLS 機制不變。Better Auth 透過 Drizzle adapter 讀寫四張 auth 表格，`app_server` 直接有這四張表格的權限。

**Tech Stack:** Next.js 16、Drizzle ORM + postgres.js、Better Auth（Drizzle adapter、Google provider）、dbmate、Postgres 17（Docker / GitHub Actions service container / Neon）、Vitest。

**Spec:** `docs/superpowers/specs/2026-12-13-neon-migration-design.md`

## Global Constraints

- 動手寫 Next.js 相關程式碼前，先讀 `node_modules/next/dist/docs/` 對應的文件（`AGENTS.md` 的要求）。Better Auth 的 API 以安裝版本的文件為準，計劃裡的 API 名稱若和文件不同，照文件並在計劃裡註記。
- user id 是 Better Auth 預設的字串 id：`users.id`、`profiles.user_id`、`workspaces.owner_id` 都是 `text`。其他表格的 id 維持 uuid。
- `set_config('app.user_id', ..., true)`：第三個參數一定是 `true`。
- `app.current_user_id()` 一定要有 `nullif(..., '')`；policy 裡寫成 `(select app.current_user_id())`。
- `app_server` 對應用資料表沒有直接權限（`noinherit`，只能 `set local role app_user`），只直接擁有四張 auth 表格的權限。
- 連線角色（`app_server`、`app_user`）不能是表格擁有者，也不能有 `bypassrls`。表格由管理連線（`DATABASE_ADMIN_URL`）建立。
- dbmate 一律用 `DATABASE_ADMIN_URL`，不能用 `DATABASE_URL`。
- db 測試只能連 localhost（保留 `assertLocalOnly`），測試使用者是 `*@test.invalid`。
- 不改 `.env.prod`。不改舊的 specs 和 plans。
- 不限制誰能登入。
- UI 文字是日文，放在 `src/messages/ja.ts`。

## Review Focus

1. **用連線池時 user id 殘留**：同一條連線先被 A 用過、交易結束後被沒有登入的請求拿到，必須查不到任何資料（`current_setting` 變回空字串，`nullif` 讓它變 null）。→ Task 1 的 `isolation.test.ts` 測試「交易結束後同一條連線查不到資料」。
2. **Better Auth 寫入 auth 表格的權限**：`app_server` 沒有切換角色時，要能讀寫 `users`、`sessions`、`accounts`、`verifications`，但讀不到 `workspaces`。→ Task 1 的 `auth-tables.test.ts`。
3. **新使用者沒有名字**：Google 帳號的 `name` 是空字串時，display name 用 Email 的 @ 前面，長度不超過 50。→ Task 1 的 `auth-tables.test.ts`。
4. **刪除帳號後的資料**：profile、workspace、應募、行程、session、account 全部被刪除，別的使用者的資料不受影響。→ Task 2 的 `account.test.ts`。
5. **登入失敗時的畫面**：使用者在 Google 同意畫面按取消，要回到看得懂的錯誤頁，有連結回登入頁，而不是 Better Auth 的預設錯誤頁。→ Task 2 Step 的手動確認（OAuth 流程不寫自動測試）。

---

## 檔案結構

新增：
- `docker-compose.yml`：本機 Postgres 17（host port 5433）。
- `db/local-init.sql`：只給 Docker 第一次啟動用，先建立有密碼的 `app_server`。
- `db/migrations/20261213000001_baseline.sql`：合併後的起點 migration。
- `src/lib/auth/auth.ts`：Better Auth 設定（server 端）。
- `src/lib/auth/auth-client.ts`：Better Auth 的瀏覽器 client。
- `src/lib/auth/users.ts`：直接操作 `users` 表格（刪除帳號）。
- `src/app/api/auth/[...all]/route.ts`：Better Auth 的 route handler。
- `tests/db/auth-tables.test.ts`、`tests/db/account.test.ts`。

刪除：
- `supabase/`（整個資料夾）、`src/lib/supabase/`
- `src/app/(auth)/signup/`、`src/app/(auth)/reset-password/`、`src/app/auth/callback/`、`src/app/auth/confirm/`
- `src/lib/auth/client-auth.ts`、`src/lib/auth/schemas.ts`、`src/lib/auth/safe-next.ts`（確認沒有其他地方使用）

修改：`src/lib/db/{index,client,schema}.ts`、`src/lib/auth/{require-user,actions}.ts`、`src/lib/profile/actions.ts`、`src/proxy.ts`、`src/app/(auth)/login/*`、`src/app/(auth)/google-button.tsx`、`src/app/auth/error/page.tsx`、`src/messages/ja.ts`、`tests/helpers/users.ts`、`tests/setup/{global-db,local-only}.ts`、`tests/db/isolation.test.ts`、`.github/workflows/vitest.yml`、`package.json`、`.env.example`、`.env.local`、`AGENTS.md`、`phase_1.md`、`README.md`。

---

### Task 0: 建立分支

- [x] **Step 1:** 捨棄工作區裡 `package.json` / `pnpm-lock.yaml` 還沒 commit 的 `supabase` CLI 升級（3.5.0 → 3.6.0），使用者已同意：`git restore package.json pnpm-lock.yaml`。然後從 `main` 建立分支 `feat/neon-migration`。
- [x] **Step 2:** commit spec 和這份計劃：

```bash
git add docs/superpowers/specs/2026-12-13-neon-migration-design.md docs/superpowers/plans/2026-12-13-neon-migration.md
git commit -m "docs: Neon 遷移的設計與計劃 (#14)"
```

---

### Task 1: 本機 Postgres、起點 migration、RLS 機制、測試基礎

這個 task 結束時，`pnpm test` 對 Docker 的 Postgres 全部通過。app 的登入還是 Supabase 的程式碼（執行時會壞），Task 2 再換掉。

**Files:**
- Create: `docker-compose.yml`、`db/local-init.sql`、`db/migrations/20261213000001_baseline.sql`、`tests/db/auth-tables.test.ts`
- Modify: `package.json`、`.env.local`、`.env.example`、`src/lib/db/index.ts`、`src/lib/db/client.ts`、`src/lib/db/schema.ts`、`src/lib/auth/require-user.ts`（只改型別）、`tests/helpers/users.ts`、`tests/setup/global-db.ts`、`tests/setup/local-only.ts`、`tests/db/isolation.test.ts`、`.github/workflows/vitest.yml`

**Interfaces:**
- Produces:
  - `export type AuthUser = { id: string; email: string }`（`src/lib/auth/require-user.ts`）。`requireUser(): Promise<{ user: AuthUser }>`。
  - `withUser<T>(fn: (tx: DbTx, user: AuthUser) => Promise<T>): Promise<T>`
  - `schema.ts` 新增 `users`、`sessions`、`accounts`、`verifications`（Drizzle 欄位名稱 camelCase，DB 欄位 snake_case）。
  - `createTestUser(label: string, name?: string): Promise<TestUser>`、`deleteTestUser(user)`：直接寫 `users` 表格。
  - DB 角色 `app_user`、函式 `app.current_user_id() returns text`。
  - `pnpm db:migrate`

- [x] **Step 1: 本機 Postgres**

`docker-compose.yml`：服務 `db`，image `postgres:17`，`POSTGRES_PASSWORD=postgres`，host port `5433:5432`，volume 保存資料，`./db/local-init.sql` 掛到 `/docker-entrypoint-initdb.d/`。

`db/local-init.sql`：`create role app_server noinherit login password 'app_server_local';`（註解寫明只在本機 Docker 第一次啟動時執行）。

Run: `docker compose up -d db`，然後 `docker compose exec db psql -U postgres -c "\du"`
Expected: 看到 `app_server`，屬性有 `No inheritance`。

- [x] **Step 2: dbmate**

安裝 `dbmate`（devDependency）。`package.json` 新增：

```json
"db:migrate": "dbmate --env-file .env.local -e DATABASE_ADMIN_URL --no-dump-schema --wait migrate"
```

`.env.local` 改成（Supabase 的變數這個 task 先留著，Task 3 再刪）：

```
DATABASE_URL=postgres://app_server:app_server_local@localhost:5433/postgres
DATABASE_ADMIN_URL=postgres://postgres:postgres@localhost:5433/postgres
```

`.env.example` 的兩個 DATABASE 變數加上同樣格式的本機範例值。確認 dbmate 在 `.env.local` 不存在時（CI）不會報錯；會報錯的話，CI 改成直接呼叫 `pnpm exec dbmate -e DATABASE_ADMIN_URL --no-dump-schema --wait migrate`。

- [x] **Step 3: 起點 migration**

`db/migrations/20261213000001_baseline.sql`，`-- migrate:up` 放全部內容，`-- migrate:down` 留空並註解「起點不提供 down」。內容是 `supabase/migrations` 10 個檔案套用完的**最終狀態**，依下面規則改寫：

| 原本 | 改成 |
|---|---|
| `references auth.users (id)` | `references public.users (id)`，欄位型別 `uuid` → `text`（`profiles.user_id`、`workspaces.owner_id`） |
| `(select auth.uid())` | `(select app.current_user_id())` |
| `to authenticated`、`grant ... to authenticated` | `to app_user` |
| `from anon, authenticated`、`from public, anon` 等 | 拿掉 `anon`，只保留 `public` / `app_user` |
| `create extension ... with schema extensions` | `create extension if not exists btree_gist` |
| `create_workspace` 函式、`source_type` 欄位 | 不要出現（已被後續 migration 刪除） |
| `handle_new_user` + `on_auth_user_created` | 見下方，改掛在 `public.users` |
| 註解裡的 Supabase、migration 檔名 | 改成現在的說法 |

開頭的角色和 `app` schema：

```sql
create role app_user nologin;
do $$ begin
  if not exists (select from pg_roles where rolname = 'app_server') then
    create role app_server noinherit nologin;  -- 本機已由 db/local-init.sql 建立；Neon 上由這裡建立，密碼手動設定
  end if;
end $$;
grant app_user to app_server;

create schema app;
create function app.current_user_id() returns text
language sql stable as $$
  select nullif(current_setting('app.user_id', true), '')
$$;
revoke all on schema app from public;
grant usage on schema app to app_user;
revoke execute on function app.current_user_id() from public;
grant execute on function app.current_user_id() to app_user;
```

auth 表格：`users`、`sessions`、`accounts`、`verifications`，欄位照 spec 討論的版本（`users`: id, name, email unique, email_verified, image, created_at, updated_at；`sessions`: id, user_id → users cascade, token unique, expires_at, ip_address, user_agent, created_at, updated_at；`accounts`: id, user_id → users cascade, account_id, provider_id, access_token, refresh_token, id_token, access_token_expires_at, refresh_token_expires_at, scope, password, created_at, updated_at；`verifications`: id, identifier, value, expires_at, created_at, updated_at）。時間欄位都是 `timestamptz`，`created_at` / `updated_at` 預設 `now()`。安裝 Better Auth 前先照這份寫；Task 2 安裝後用 Better Auth CLI 的 `generate` 比對欄位，有差異就改這個檔案（還沒上線，可以直接改起點）。

```sql
grant select, insert, update, delete
  on public.users, public.sessions, public.accounts, public.verifications to app_server;
```

profile trigger：`public.handle_new_user()`，`security definer`、`set search_path = ''`，`after insert on public.users`。display name 是 `left(coalesce(nullif(btrim(new.name), ''), split_part(new.email, '@', 1)), 50)`，notify_email 是 `new.email`。`revoke execute ... from public`。

- [x] **Step 4: 套用 migration**

Run: `pnpm db:migrate`
Expected: `Applying: 20261213000001_baseline.sql`，沒有錯誤。再跑一次沒有任何輸出（已套用）。

- [x] **Step 5: `schema.ts`、`withUser`、`client.ts`、`AuthUser`**

- `schema.ts`：`profiles.userId`、`workspaces.ownerId` 改成 `text`；新增四張 auth 表格的 Drizzle 定義（TS 欄位名稱用 Better Auth 的 camelCase：`emailVerified`、`userId`、`expiresAt`、`accountId`、`providerId` 等）。開頭註解的 `supabase/migrations` 改成 `db/migrations`。
- `require-user.ts`：新增 `AuthUser`，`requireUser` 回傳 `{ user: { id: user.id, email: user.email ?? '' } }`（這個 task 還是 Supabase，只換型別）。
- `index.ts`：`withUser` 改成 `set_config('app.user_id', ${user.id}, true)` 加 `set local role app_user`，型別用 `AuthUser`，註解跟著改。
- `client.ts`：註解裡的 `authenticated` → `app_user`，Supabase 連線池 → Neon pooled connection。
- `src/lib/events/constants.ts` 註解裡的 migration 路徑改成 `db/migrations/20261213000001_baseline.sql`。

Run: `pnpm db:check`
Expected: 沒有任何問題（含四張 auth 表格）。

- [x] **Step 6: 測試基礎**

- `tests/helpers/users.ts`：`createTestUser(label, name = label)` 用 `tests/helpers/db.ts` 的 `admin` 插入 `users`（`id` 用 `randomUUID()`、`email` 維持 `${label}-xxxxxxxx@test.invalid`、`email_verified` true）；`deleteTestUser` 刪 `users` 那一筆。不再 import supabase-js。
- `tests/setup/global-db.ts`：連線失敗訊息改成「先に `docker compose up -d db` と `pnpm db:migrate` を実行してください」；清理改成 `delete from users where email like '%@test.invalid'`。
- `tests/setup/local-only.ts`：檢查的變數只剩 `DATABASE_URL`、`DATABASE_ADMIN_URL`，訊息裡的 Supabase 改成「ローカルの Postgres」。

- [x] **Step 7: 寫新的失敗測試**

`tests/db/auth-tables.test.ts`：

```ts
it('app_server can use the auth tables without switching roles', async () => {
  // raw = postgres(DATABASE_URL)
  await expect(raw`select id from users limit 1`).resolves.toBeDefined();
  await expect(raw`select id from sessions limit 1`).resolves.toBeDefined();
  await expect(raw`select id from accounts limit 1`).resolves.toBeDefined();
  await expect(raw`select id from verifications limit 1`).resolves.toBeDefined();
});

it('creates a profile when a user is inserted', async () => {
  const u = await createTestUser('profile', 'テスト 太郎');
  const [p] = await admin`select display_name, notify_email, timezone from profiles where user_id = ${u.id}`;
  expect(p).toEqual({ display_name: 'テスト 太郎', notify_email: u.email, timezone: 'Asia/Tokyo' });
});

it('falls back to the email local part when the name is empty', async () => {
  const u = await createTestUser('noname', '');
  const [p] = await admin`select display_name from profiles where user_id = ${u.id}`;
  expect(p.display_name).toBe(u.email.split('@')[0]);
});
```

`tests/db/isolation.test.ts`：
- `app_server role` 的測試名稱改成 `without switching to app_user (withUser)`，斷言不變。
- 新增「交易結束後同一條連線查不到資料」：用 `max: 1` 的 `app_server` 連線，先在交易內 `set_config('app.user_id', A.id, true)` + `set local role app_user` 查到 A 的 workspace，交易結束後在同一條連線開新交易、只 `set local role app_user` 不設定 user id，`select * from workspaces` 回傳 `[]`。

Run: `pnpm test`
Expected: 在這一步之前寫的程式碼都完成的話應該已經通過；如果有失敗，修正 migration 或 helper 直到通過。新測試至少要在改錯 trigger 或拿掉 `nullif` 時會失敗（手動改一下確認一次再改回來）。

- [x] **Step 8: CI**

`.github/workflows/vitest.yml`：
- 拿掉 Start Supabase 和 Set test env。
- 新增 `services.postgres`：`postgres:17`，`POSTGRES_PASSWORD: postgres`，port `5432:5432`，`--health-cmd pg_isready`。
- job 的 `env`：`DATABASE_ADMIN_URL=postgres://postgres:postgres@localhost:5432/postgres`、`DATABASE_URL=postgres://app_server:app_server_local@localhost:5432/postgres`。
- Run Vitest 之前兩個 step：`pnpm db:migrate`（或 Step 2 決定的直接呼叫），然後 `psql "$DATABASE_ADMIN_URL" -c "alter role app_server login password 'app_server_local'"`（CI 沒有 `local-init.sql`）。

推上去之前先在本機確認 `pnpm test` 全部通過。

- [x] **Step 9: Commit**

```bash
git add docker-compose.yml db package.json pnpm-lock.yaml .env.example src/lib/db src/lib/auth/require-user.ts src/lib/events/constants.ts tests .github/workflows/vitest.yml
git commit -m "feat: DB 改用一般 Postgres 與 dbmate，RLS 改用 app.current_user_id() (#14)"
```

---

### Task 2: Better Auth（只用 Google）

**Files:**
- Create: `src/lib/auth/auth.ts`、`src/lib/auth/auth-client.ts`、`src/lib/auth/users.ts`、`src/app/api/auth/[...all]/route.ts`、`tests/db/account.test.ts`
- Modify: `src/lib/auth/require-user.ts`、`src/lib/auth/actions.ts`、`src/lib/profile/actions.ts`、`src/proxy.ts`、`src/app/(auth)/login/page.tsx`、`src/app/(auth)/login/login-form.tsx`、`src/app/(auth)/google-button.tsx`、`src/app/auth/error/page.tsx`、`src/messages/ja.ts`、`.env.local`、`.env.example`、`.github/workflows/vitest.yml`
- Delete: `src/app/(auth)/signup/`、`src/app/(auth)/reset-password/`、`src/app/auth/callback/`、`src/app/auth/confirm/`、`src/lib/auth/client-auth.ts`、`src/lib/auth/schemas.ts`、`src/lib/auth/safe-next.ts`、`src/lib/supabase/session.ts`

**Interfaces:**
- Consumes: `AuthUser`、`users` 等 Drizzle 表格、`db`（`src/lib/db/client.ts`）
- Produces:
  - `export const auth`（`src/lib/auth/auth.ts`）
  - `export const authClient`（`src/lib/auth/auth-client.ts`）
  - `requireUser()`、`redirectIfLoggedIn()` 簽名不變

- [x] **Step 1: 安裝和設定**

安裝 `better-auth`。先讀它的 Next.js 整合和 Drizzle adapter 文件，以及 `node_modules/next/dist/docs/` 的 proxy 和 route handler 文件。

用 Better Auth CLI 的 `generate` 產生 Drizzle schema（輸出到 scratchpad，不要覆蓋 `schema.ts`），和 Task 1 的四張表格比對。有差異就改起點 migration 和 `schema.ts`，然後 `docker compose down -v && docker compose up -d db && pnpm db:migrate && pnpm db:check`。

`src/lib/auth/auth.ts`（`import 'server-only'`）：
- `database: drizzleAdapter(db, { provider: 'pg', usePlural: true, schema: { users, sessions, accounts, verifications } })`
- `socialProviders.google`：`clientId` / `clientSecret` 讀 `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`
- 不開 `emailAndPassword`
- `plugins: [nextCookies()]`（放最後）
- secret、base URL 用 Better Auth 預設讀的環境變數（`BETTER_AUTH_SECRET`、`BETTER_AUTH_URL`）

`src/lib/db/client.ts` 的註解改成「只給 `./index.ts` 和 `src/lib/auth/`（`auth.ts`、`users.ts`）使用：auth 表格不經過 `withUser`」。

`src/app/api/auth/[...all]/route.ts`：`export const { GET, POST } = toNextJsHandler(auth)`。

`src/lib/auth/auth-client.ts`（`'use client'`）：`createAuthClient()`。

`.env.local` 和 `.env.example` 新增 `BETTER_AUTH_SECRET`、`BETTER_AUTH_URL=http://localhost:3000`、`GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET`（`.env.local` 的 secret 用 `openssl rand -base64 32` 產生；Google 的值留空，等使用者在 Task 4 填）。CI 的 `env` 加上 `BETTER_AUTH_SECRET` 的測試用假值，Google 兩個給假值。

- [x] **Step 2: 寫刪除帳號的失敗測試**

`tests/db/account.test.ts`：

```ts
it('deleteAccount removes the user and everything they own, and nobody else’s data', async () => {
  // A：workspace + 一筆應募 + 一筆行程 + 一筆 sessions + 一筆 accounts；B：一個 workspace
  actAs(A);
  const digest = await thrownDigest(deleteAccount(null, form({ confirmation: ACCOUNT_DELETE_CONFIRMATION })));
  expect(redirectTarget(digest)).toBe('/login');
  for (const table of ['users', 'profiles', 'workspaces', 'applications', 'events', 'sessions', 'accounts']) {
    // 依表格用 A.id / wsA.id 查，筆數都是 0
  }
  expect(await admin`select id from workspaces where id = ${wsB.id}`).toHaveLength(1);
});

it('deleteAccount does nothing when the confirmation text does not match', async () => {
  actAs(A);
  const result = await deleteAccount(null, form({ confirmation: 'x' }));
  expect(result).toEqual({ ok: false, error: ja.profile.deleteMismatch });
  expect(await admin`select id from users where id = ${A.id}`).toHaveLength(1);
});
```

Run: `pnpm vitest run --project db tests/db/account.test.ts`
Expected: FAIL（目前 `deleteAccount` 還在呼叫 Supabase 的 admin API）。

- [x] **Step 3: 改寫 auth 相關程式碼**

- `require-user.ts`：`requireUser` 和 `redirectIfLoggedIn` 改用 `auth.api.getSession({ headers: await headers() })`，`requireUser` 維持 React `cache`，回傳 `AuthUser`。
- `proxy.ts`：把 `updateSession` 的邏輯直接寫在這裡，改用 Better Auth 的 session cookie 判斷（`getSessionCookie`，import 路徑照文件）。只做導向；公開路徑是 `/login`、`/auth/error`、`/api/auth`。刪除 `src/lib/supabase/session.ts`。
- `actions.ts`：`signOut()` 改成 `auth.api.signOut({ headers: await headers() })` 後 `redirect('/login')`。
- 新增 `src/lib/auth/users.ts`（`import 'server-only'`）：`deleteUser(id: string): Promise<void>`，用 `db` 刪除 `users` 那一筆（`app_server` 有權限，其他資料靠 cascade）。
- `profile/actions.ts`：`deleteAccount` 確認文字後呼叫 `deleteUser(user.id)`，再 `auth.api.signOut(...).catch(() => {})`，最後 `redirect('/login')`。拿掉 Supabase 的 import，註解跟著改。
- `google-button.tsx`：拿掉 `googleAuthEnabled` 和「または」分隔線。按鈕呼叫 `authClient.signIn.social({ provider: 'google', callbackURL: '/', errorCallbackURL: '/auth/error' })`，失敗時顯示 `ja.common.unexpectedError`。
- `login-form.tsx` / `login/page.tsx`：只剩 Google 按鈕，拿掉 Email 表單、忘記密碼、註冊連結。
- `auth/error/page.tsx`：標題 `ja.auth.loginFailedTitle`、內文 `ja.auth.loginFailed`，只留回登入頁的連結。
- `ja.ts`：新增 `loginFailedTitle: 'ログインできませんでした'`、`loginFailed: 'Google でのログインに失敗しました。もう一度お試しください。'`；刪除只有 Email 登入在用的 key（刪完跑 `pnpm exec tsc --noEmit` 確認沒有人引用）。
- 刪除這個 task 的 Delete 清單裡的檔案。

- [x] **Step 4: 跑測試**

Run: `pnpm test`
Expected: 全部 PASS，包含 `account.test.ts`。

Run: `pnpm lint` 和 `pnpm exec tsc --noEmit`
Expected: 沒有錯誤。

- [x] **Step 5: Commit**

```bash
git add -A src tests .env.example .github/workflows/vitest.yml package.json pnpm-lock.yaml db
git commit -m "feat: 登入改用 Better Auth，只保留 Google (#14)"
```

---

### Task 3: 移除 Supabase、更新文件

**Files:**
- Delete: `supabase/`、`src/lib/supabase/`
- Modify: `package.json`、`.env.example`、`.env.local`、`AGENTS.md`、`phase_1.md`、`README.md`

- [x] **Step 1: 移除套件和檔案**

`pnpm remove @supabase/ssr @supabase/supabase-js supabase`，刪除 `supabase/`、`src/lib/supabase/`。

`.env.example`、`.env.local`：刪除 `NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SECRET_KEY`、`NEXT_PUBLIC_GOOGLE_AUTH_ENABLED` 和相關註解。`NEXT_PUBLIC_SITE_URL` 如果已經沒有程式碼使用，也一併刪除。

Run: `git grep -n -i supabase -- src tests .github package.json .env.example scripts`
Expected: 沒有結果。

- [x] **Step 2: 文件**

- `AGENTS.md` 的「測試」：db 測試需要本機 Postgres（`docker compose up -d db`、`pnpm db:migrate`），取代 `supabase start`。保留其餘內容。
- `phase_1.md`：註冊與登入、密碼重設、頁面清單、架構圖、技術選擇表、資料表說明、完成條件裡的 Supabase 和 Email 登入，改成 Google 登入（Better Auth）和 Neon。密碼重設那一列刪除。
- `README.md`：有本機開發步驟的話，改成 Docker + `pnpm db:migrate`，並寫上 Google OAuth client 的設定方法（Task 4 Step 1 的內容）。

- [x] **Step 3: 全部驗證**

Run: `pnpm test`、`pnpm lint`、`pnpm build`
Expected: 全部成功。

- [x] **Step 4: Commit**

```bash
git add -A
git commit -m "chore: 移除 Supabase (#14)"
```

確認 `git status` 裡沒有 `.env.local`、`.env.prod`。

---

### Task 4: 手動設定與確認（使用者）

這個 task 由使用者執行，Claude 提供步驟並在旁邊協助。

- [x] **Step 1: Google OAuth client**

Google Cloud Console → 建立專案 → OAuth consent screen（External，scope 只要 `openid`、`email`、`profile`，自己加為 test user 或直接發布）→ Credentials 建立 OAuth client ID（Web application）。Authorized redirect URI：`http://localhost:3000/api/auth/callback/google`（路徑以 Better Auth 文件為準）。把 client ID / secret 填進 `.env.local`。

- [x] **Step 2: 本機手動確認**

使用者啟動 dev server，確認：
- 沒有登入時打開 `/` 會被導向 `/login`
- 用 Google 登入後回到首頁，`profiles` 的 display name 是 Google 帳號的名字
- 可以建立 workspace、應募、行程
- 登出後回到 `/login`，再打開 `/` 會被導向 `/login`
- 在 Google 同意畫面按取消，會看到 `/auth/error` 的畫面，有回登入頁的連結
- 刪除帳號後回到 `/login`，DB 裡那個 user 的資料都不見了

- [ ] **Step 3: Neon**

1. 建立 Neon 專案，Postgres 17，區域選離東京最近的。
2. 用擁有者角色、非 pooled（host 沒有 `-pooler`）的連線字串當 `DATABASE_ADMIN_URL` 套用 migration：`pnpm exec dbmate -e DATABASE_ADMIN_URL --no-dump-schema migrate`（在 shell 裡設定 `DATABASE_ADMIN_URL`，不要寫進 `.env.local`）。
3. 在 Neon 的 SQL Editor 執行 `alter role app_server login password '<隨機產生的長密碼>'`。
4. 正式環境的 `DATABASE_URL` 用 `app_server` 和 Neon 的 pooled 連線字串。部署時再設定，`.env.prod` 由使用者自己更新。

- [ ] **Step 4: 停用 Supabase**

確認舊的 Supabase 專案沒有要留的資料後，在 Supabase dashboard 停用或刪除。

---

## 實作時和計劃不同的地方

Task 1–3 已完成，Task 4 由使用者手動執行。

- **連線字串**：本機和 CI 的 `DATABASE_URL`、`DATABASE_ADMIN_URL` 用 `127.0.0.1` 並加上 `?sslmode=disable`。dbmate 預設 `sslmode=require`，連本機 Postgres 會失敗。
- **CI 套用 migration**：直接呼叫 `pnpm exec dbmate -e DATABASE_ADMIN_URL --no-dump-schema --wait migrate`，不用 `pnpm db:migrate`（CI 沒有 `.env.local`）。已在沒有 `local-init.sql` 的臨時 Postgres 上確認可行（等同 Neon 的情況）。
- **測試順序**：Task 1 的新測試寫在 migration 之後（照計劃順序），用故意弄壞程式碼確認測試抓得到：trigger 不讀 name → profile 測試失敗；`set_config(..., false)` → 連線池測試失敗。
- **多加的東西**：`sessions.user_id`、`accounts.user_id`、`verifications.identifier` 的 index；「名字超過 50 字會被截斷」的測試。
- **Better Auth 欄位比對**：沒有跑 CLI 的 `generate`，改成直接比對 `@better-auth/core` 1.7.30 的 `dist/db/get-tables.mjs`（同一個來源，CLI 需要額外的設定檔）。欄位完全一致，migration 不用改。
- **登入頁**：刪除 `login-form.tsx`，`login/page.tsx` 直接放 `GoogleLoginButton`（唯一的操作，用 primary 樣式）。
- **刪除帳號**：`auth.api.signOut` 整段包在 try/catch（`headers()` 在 request 外會在 `.catch` 生效前就丟例外）。
- **`NEXT_PUBLIC_SITE_URL`**：spec 說保留，但刪掉 `client-auth.ts` 之後沒有任何程式碼使用，所以一併刪除。
- **README**：原本只有 create-next-app 的範本，沒有本機開發步驟。新增「本機開發」（Docker、`pnpm db:migrate`、Google OAuth client 設定）和「正式環境（Neon）」兩節。
- **`phase_1.md`**：「背景工作使用 service role 連線」改成「不經過使用者的 session（不用 withUser）」。

### 最終 review 後的修正

- **session cookie 不會延長**：Better Auth 每天延長一次 DB 裡的 session，但頁面（Server Component）裡寫不了 cookie，瀏覽器的 cookie 照樣 7 天後過期，每天使用的人也會每週被登出一次。改成 `proxy.ts` 在有 session cookie 時呼叫 `auth.api.getSession({ asResponse: true })`，把回傳的 `set-cookie` 轉給瀏覽器；session 無效時也直接導向 `/login`。測試：`tests/db/proxy.test.ts`。另外在 build 後的 server 上用真的 session 確認過。
- **state 解析前的 OAuth 錯誤**（state cookie 對不上、回上一頁、按兩次）原本會落到 Better Auth 內建的英文錯誤頁。`auth.ts` 加上 `onAPIError: { errorURL: '/auth/error' }`。測試：`tests/db/auth-errors.test.ts`。
- **本機 Postgres 只綁 localhost**：`docker-compose.yml` 的 port 改成 `127.0.0.1:5433:5432`，同一個網路的其他機器連不進來。
- 補上漏改的註解：`src/lib/db/client.ts`（auth 也會直接使用）、`vitest.config.mts`（Supabase → Postgres）。
