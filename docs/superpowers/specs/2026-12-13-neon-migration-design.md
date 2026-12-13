# 遷移到 Neon，登入改為只用 Google：設計

對應 issue #14。

## 目的

這個專案目前自用，找完工作後可能一年以上不會使用。Supabase 免費專案閒置一週就會被暫停，可恢復的期限是 90 天到 1 年（官方文件前後不一致），長期放著有資料拿不回來的風險。Neon 免費方案閒置時 compute 會縮到零，下次連線就自動醒來，不用手動恢復。

成功的樣子：一年後打開 app，用 Google 登入就能直接使用。

## 目標

- DB 搬到 Neon，當作一般的 Postgres 使用（不用 Neon 的其他服務）。
- 完全移除 Supabase：套件、環境變數、`supabase/` 資料夾、本機開發與 CI 的依賴。
- 登入只用 Google（Better Auth），不需要寄信服務，也不需要網域。

## 不做

- 不搬資料。目前沒有正式資料，Neon 從零開始；舊的 Supabase 專案確認沒有要留的資料後再手動停用。
- 不改 `.env.prod`（使用者自己處理）。
- 不改應用功能，例如應募、行程、workspace 的行為都維持原樣。
- 不限制誰能登入：任何 Google 帳號都能建立帳號，跟現在開放 Email 註冊一樣（使用者決定，之後需要再加）。
- 不改舊的 specs 和 plans：它們是當時的紀錄，保留原文。

## 不能發生的事

- RLS 失效：A 使用者讀得到或改得了 B 的資料。只有一個使用者時平常看不出來，所以一定要靠測試確認。
- `app_server` 直接查應用資料表能成功：忘了包 `withUser` 的查詢必須直接失敗，跟現在一樣。

## 做法（已決定）

### Auth：自己安裝的 Better Auth

只開 `socialProviders.google`，透過 Drizzle adapter 存在 Neon 裡。不用 Neon Auth，原因是：

- Neon Auth 是託管服務，本機和 CI 跑不起來。
- 多綁一層服務，而且 Neon Auth 已經整個重做過一次，長期放著 API 可能會變。
- 只用 Google 的話，Better Auth 的設定很少，Neon Auth 能幫的不多。

### Migration：合併成一個新的起點，用 dbmate 套用

考慮過的做法：

- **合併成一個新的起點（採用）**：把 `supabase/migrations` 的 10 個檔案整理成一份不依賴 Supabase 的 schema，舊檔案刪掉。Neon 是全新的 DB，沒有「已經套用過」的問題；有些舊 migration 是先建立再刪掉（`create_workspace`、`source_type`），合併後比較好讀。舊的歷史留在 git 裡。
- 逐一修改原本的 10 個檔案：保留時間順序，但要改很多檔案，先建後刪的部分會留著讓人看不懂。

套用工具：

- **dbmate（使用者選擇）**：成熟的工具，跑純 SQL 檔，每個檔案分 `-- migrate:up` / `-- migrate:down` 區塊。
- 自己寫小腳本：不用新增套件，但要自己維護。
- drizzle-kit：產生不了 RLS、trigger、角色，而且會跟「DB 結構以 migrations 為準，`schema.ts` 只給查詢用」的做法衝突，所以不考慮。

### 本機與 CI 的 Postgres

本機用 Docker（docker-compose），CI 用 GitHub Actions 的 Postgres service container。版本跟 Neon 專案一致。

## DB 設計

### 角色與權限

保留現在的設計，只把 Supabase 提供的東西換成自己的：

| 現在（Supabase） | 遷移後 |
|---|---|
| `authenticated` 角色 | 自己建的角色（名稱由實作決定，例如 `app_user`） |
| `anon` 角色 | 不需要，相關的 `revoke ... from anon` 拿掉 |
| `auth.uid()` | `app.current_user_id()` |
| `request.jwt.claims` | `app.user_id` |
| `auth.users` | Better Auth 的 user 表格 |

- `app_server`：`noinherit`，可以切換成上面的角色。對應用資料表沒有直接權限，維持「忘了包 `withUser` 就失敗」。
- `app.current_user_id()`：

  ```sql
  create function app.current_user_id() returns text
  language sql stable as $$
    select nullif(current_setting('app.user_id', true), '')
  $$;
  ```

  `nullif` 是必要的：同一條連線上用過 `set_config(..., true)` 之後，交易結束時值會變回空字串，不是 null。policy 裡維持 `(select app.current_user_id())` 的寫法，讓每次查詢只算一次。
- `withUser`（`src/lib/db/index.ts`）改成 `set_config('app.user_id', user.id, true)` 加上 `set local role <新角色>`。第三個參數一定是 `true`，設定只在這筆交易內有效，用連線池時才不會把上一個人的 id 留在連線上。
- 連線角色不能是表格的擁有者，也不能有 `bypassrls`，不然 RLS 不會生效。表格由管理角色（migration 用的連線）建立。

### Better Auth 的表格

- user / session / account / verification 四張表格寫在起點 migration 裡，欄位照 Better Auth 的 schema。Drizzle 定義也加到 `src/lib/db/schema.ts`，給 adapter 使用。
- user id 用 Better Auth 預設的字串 id（使用者決定）。`profiles.user_id`、`workspaces.owner_id` 改成 `text`，外鍵指向新的 user 表格；`schema.ts` 的這兩個欄位跟著改成 `text`。其他表格的 id 維持 uuid。
- Better Auth 登入時還不知道是誰，沒辦法走 `withUser`。所以 `app_server` **直接**擁有這四張表格需要的權限，不開 RLS。應用資料表維持只能透過 `withUser` 存取。
- 刪除 user 時，profile、workspace 和底下的資料都跟著 cascade 刪除（現有的外鍵已經是 `on delete cascade`）。

### 註冊時建立 profile

用 trigger 掛在新的 user 表格上，取代原本的 `on_auth_user_created`。display name 改從 Better Auth 的 `name` 欄位取（原本是 `raw_user_meta_data ->> 'full_name'`），沒有的話一樣用 Email 的 @ 前面。

### 其他

- `btree_gist`：Neon 沒有 Supabase 的 `extensions` schema，改成一般的 `create extension if not exists btree_gist`。
- `app_server` 的密碼不寫在 migration：本機和 CI 由設定步驟給 `app_server_local`，Neon 上手動設定。
- dbmate 用管理角色的連線（`DATABASE_ADMIN_URL`）執行，不能用 `DATABASE_URL`（那是 `app_server`）。dbmate 預設讀 `DATABASE_URL`，要用 `-e DATABASE_ADMIN_URL` 指定。
- 正式環境走 Neon 的 pooled connection（transaction 模式）。`client.ts` 已經設了 `prepare: false`，註解改成 Neon。

## App 的改動

### 登入流程

- `/login` 只剩 Google 登入按鈕。
- 刪除：`/signup`、`/reset-password`（含 `update`）、`/auth/confirm`、`client-auth.ts` 裡 Email 相關的函式、`supabase/templates`、Email 表單用的 schema 和訊息文字。
- `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED` 拿掉，Google 登入一定會顯示。
- OAuth callback 改由 Better Auth 的 route handler 處理，`/auth/callback` 不再需要。`/auth/error` 視 Better Auth 的錯誤導向方式決定保留或刪除。
- 登出改用 Better Auth。

### 取得目前使用者

- `requireUser()` 改用 Better Auth 在 server 端取得 session。回傳型別換成自己的使用者型別（至少有 `id`、`email`），不再用 Supabase 的 `User`。`withUser` 和所有用到 `User` 型別的地方跟著改。
- `proxy.ts` 只做導向，跟現在一樣：沒有 session cookie 就導向 `/login`，真正的權限檢查還是在每個頁面和 Server Action 裡。公開路徑剩 `/login` 和 Better Auth 的 API 路徑。
- `redirectIfLoggedIn()` 保留，給登入頁使用。

### 刪除帳號

`profile/actions.ts` 改成刪除 user 表格裡的那一筆（或用 Better Auth 的刪除 API），清掉 session cookie 後導向 `/login`。

### Google OAuth 設定（使用者手動）

Google 登入目前從來沒有設定過（`NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=false`）。這次搬完後 Google 是唯一的登入方式，本機開發也需要它，所以使用者要在 Google Cloud Console 建立 OAuth client，redirect URI 加上 localhost。計劃裡要寫出步驟。

## 環境變數

`.env.example` 和 `.env.local` 改成：

- 刪除 `NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SECRET_KEY`、`NEXT_PUBLIC_GOOGLE_AUTH_ENABLED`
- 保留 `DATABASE_URL`（`app_server`）、`DATABASE_ADMIN_URL`（管理用，只在開發和 migration 時使用）、`NEXT_PUBLIC_SITE_URL`
- 新增 Better Auth 和 Google 需要的：secret、base URL、Google client id / secret（名稱照 Better Auth 文件）

`.env.local` 指向本機 Docker 的 Postgres。

## 測試

現有的測試架構大部分沿用：`actAs()` 和 `requireUser` 的 mock 不變，`tests/db/isolation.test.ts` 已經有 A/B 隔離的測試。

要改的：

- `tests/helpers/users.ts`、`tests/setup/global-db.ts`：建立、刪除、清理測試使用者改成用管理連線直接寫 user 表格，不用 supabase-js。測試使用者一樣是 `*@test.invalid`。
- `tests/setup/local-only.ts`：拿掉 `NEXT_PUBLIC_SUPABASE_URL`，`DATABASE_URL`、`DATABASE_ADMIN_URL` 維持只能連本機。錯誤訊息裡的 Supabase 改掉。
- `.github/workflows/vitest.yml`：改用 Postgres service container，跑測試前用 dbmate 套用 migrations、設定 `app_server` 的密碼。
- 刪除 Email 登入相關的測試（如果有）。

要新增或確認有的：

- 新增 user 之後會自動建立 profile，display name 和 notify email 正確。
- A/B 隔離：遷移後 `isolation.test.ts` 全部通過。如果有應用資料表沒有涵蓋到，要補上。
- `app_server` 不切換角色就查不到應用資料表。
- 刪除 user 之後，profile、workspace 和底下的資料都被刪除。
- 沒有登入時 `requireUser()` 導向 `/login`（如果現在還沒有這個測試）。

不測 Google OAuth 流程本身，那是 Better Auth 的工作。上線時手動用 Google 登入一次確認。

## 文件

- `AGENTS.md` 的「測試」：`supabase start` 改成 Docker 的 Postgres，加上 `pnpm db:migrate` 之類的指令說明。
- `phase_1.md`：註冊與登入、密碼重設、頁面清單、架構圖、技術選擇、資料表說明裡的 Supabase 和 Email 登入，改成 Google 登入和 Neon。
- `README.md`：如果有本機開發的步驟，跟著改。

## 上線（使用者手動，計劃裡寫出步驟）

1. 建立 Neon 專案。
2. 用管理角色的連線套用 migrations，設定 `app_server` 的密碼。
3. 在 Google Cloud Console 加上正式環境的 redirect URI（目前沒有部署，等部署時再加）。
4. 用 Google 登入一次，確認可以建立 workspace、應募、行程。
5. 確認舊的 Supabase 專案沒有要留的資料後停用。

## 已知但不在這次範圍

- `phase_1.md` 規劃的彙整信和 Email 提醒之後還是需要寄信服務。沒有網域的話，Resend 免費方案只能寄到自己註冊的信箱，自用夠用。這跟這次的登入改動無關。
- Neon 免費方案會不會刪除長期閒置的專案，文件沒有寫清楚。

## 留給實作的

- 新角色的名稱。
- `app` schema 的權限設定（新角色要能 `usage` 和執行 `app.current_user_id()`）。
- Better Auth 的版本、和 Next.js 16 的整合方式（route handler 路徑、server 端取得 session 的 API、proxy 裡怎麼判斷 session cookie）。動手前先讀 `node_modules/next/dist/docs/` 和 Better Auth 的文件。
- Better Auth 表格的名稱（`user` 是 Postgres 保留字，可以在 Better Auth 設定裡改名）。
- migrations 資料夾的位置（dbmate 預設是 `db/migrations`）和 dbmate 的 schema dump 要不要關掉。
- Neon 專案的 Postgres 版本和區域（盡量靠近東京）。
- 本機設定 `app_server` 密碼的方式（例如 docker-compose 的 init script，或 `pnpm db:migrate` 之後跑一個 seed）。

## 實作後的補充

- `NEXT_PUBLIC_SITE_URL` 刪掉 Email 登入後已經沒有程式碼使用，所以一併刪除（本文「環境變數」原本寫保留）。
- `proxy.ts` 不只看 cookie 在不在：有 session cookie 時會查一次 session，讓 Better Auth 能延長瀏覽器的 cookie（頁面裡寫不了 cookie）。仍然只做導向，權限檢查還是在頁面和 Server Action 裡。詳見計劃最後的「實作時和計劃不同的地方」。
