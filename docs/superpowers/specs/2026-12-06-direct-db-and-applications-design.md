# 設計：資料存取改用直連 Postgres＋應募一覽

Dec 6, 2026

**規格來源**：`phase_1.md` 第 3、4、8、10、11 節。本文件只寫規格沒寫、或這次討論後決定的事；規格已經寫清楚的（欄位、到達階段的定義、統計公式、篩選規則等）以 phase_1.md 為準，不重複。

## 1. 目的與背景

### 為什麼要改資料存取

目前 server 端用 supabase-js 讀寫資料，每次呼叫都是一個獨立的 HTTP 請求（Data API／PostgREST），**沒辦法把多個寫入包成一筆交易**。應募一覽有好幾個操作必須同時寫多張表，例如改進捗要同時更新應募和寫入變更紀錄。

討論過三種做法：

| 做法 | 結論 |
|---|---|
| A. DB trigger 處理商業規則 | 不採用。使用者希望商業規則放在 TS：比較好讀、好偵錯，以後搬離 Supabase 也比較容易 |
| B. DB 函式（RPC） | 不採用。理由同上，而且只要有地方忘了呼叫 RPC、直接 update，就會漏寫紀錄 |
| C. server 直連 Postgres，在 TS 裡開交易 | **採用**。RLS 是 PostgreSQL 本身的機制，直連時在交易裡設定登入者身分並切換成 `authenticated` 角色，RLS 一樣生效（Supabase 官方 `withPostgresClient` 也是這個做法） |

採用 C 時又有兩個選項：只有新功能用直連，或全部改用直連。**使用者選擇全部改用直連**，程式裡只保留一條資料存取的路。完成後關閉 Data API，publishable key 就不能再從瀏覽器直接查資料表，RLS 變成第二道防線。

### 應募一覽

這是使用者每天會打開的主畫面：一覽所有應募、直接在表格裡更新進捗，並從上方的統計卡片看出目前的轉職進度。版面參考使用者提供的 Notion 資料庫截圖：細格線、文字自動換行、順位與進捗是帶圓點的彩色膠囊標籤、日期格式 `2026/09/12`。

## 2. 目標、非目標、反目標

**目標**

- 第一段：所有資料讀寫改成「server → 直連 Postgres（RLS 生效）」，關閉 Data API。
- 第二段：完成 phase_1.md 第 3 節（應募管理列表）與第 4 節（狀態統計），以及 workspace 設定裡的進捗選項編輯。

**非目標（這次不做）**

- 面試、行事曆、首頁提醒、「次回面接」欄位、詳細側欄的面試清單（行事曆那份計畫再做）。
- 職缺匯入、CSV 匯入（但資料表要先留好 `source_type`、`posting_text`）。
- 自動化測試（使用者決定現階段不做）。
- 多人同時編輯的衝突處理：最後寫入的人為準。

**反目標（即使能動也算失敗）**

- 有任何資料存取繞過 RLS：直連的程式碼路徑不能出現「以 `postgres` 角色執行使用者請求」的可能。
- 改進捗後，stage、變更紀錄和應募三者不一致（例如進捗改了但沒有紀錄）。
- 商業規則散在 SQL 和 TS 兩邊，看 TS 看不出完整的行為。
- 列表編輯時每格都要等 server 回應才更新畫面，操作卡頓。

## 3. 第一段：直連 Postgres

### 連線與身分

- 套件：`drizzle-orm` ＋ `postgres`（postgres.js）。
- **專用 DB 角色 `app_server`**：本身對任何資料表沒有權限，只被授予 `authenticated`（`grant authenticated to app_server`），而且是 `noinherit`，所以不切換身分就什麼都讀不到。萬一有程式忘了包 `withUser`，查詢會失敗，而不是略過 RLS。
  - migration 建立角色（`nologin`）；本機在 `supabase/seed.sql` 設定 login 與密碼；正式環境在 dashboard 的 SQL editor 手動設定密碼（列入部署清單，密碼不進 git）。
  - 連線字串放在 `DATABASE_URL`（server 端專用，不加 `NEXT_PUBLIC_`）。
- **`withUser(fn)`**（`src/lib/db/`，`server-only`）：
  1. 呼叫 `requireUser()` 取得驗證過的使用者（沒登入就導向 `/login`）。
  2. 開交易：`select set_config('request.jwt.claims', '{"sub":"<user.id>","role":"authenticated"}', true)`，再 `set local role authenticated`。
  3. 執行 `fn(tx, user)`，結束後 commit；`fn` 丟出例外就 rollback。
  - 使用者 id 只能來自 `requireUser()`，不接受任何參數傳入。
  - DB 模組**只匯出 `withUser`**，不匯出原始的 db 物件。
- 本機連 `127.0.0.1:54322`；正式環境用 Supabase 連線池的 transaction 模式，postgres.js 設 `prepare: false`。
- 型別：DB 結構仍以 `supabase/migrations/*.sql` 為準，用 `drizzle-kit pull` 從本機 DB 產生 Drizzle schema（取代 `database.types.ts` 與 `db:types` script）。

### 要改的現有程式

- `src/lib/workspaces/queries.ts`、`actions.ts`、`src/lib/profile/actions.ts`、`src/app/page.tsx` 等所有用 `supabase.from(...)` 或 `supabase.rpc(...)` 的地方，改用 `withUser`。
- `create_workspace` DB 函式刪除，改成 TS：在 `withUser` 的交易裡 insert workspace，再 insert 12 個預設選項（預設值的表搬到 TS 常數）。
- 刪除帳號維持用 Auth admin API（`createAdminClient().auth.admin.deleteUser`），那是 Auth 的功能，不是 Data API。
- `src/lib/supabase/server.ts`、`browser.ts`、`session.ts` 保留，只用於 Auth。
- 關閉 Data API：本機 `config.jsonc` 的 `api.enabled: false`；正式環境在 dashboard 關閉（列入部署清單）。

### 留在 DB 的東西

只留「不能被繞過的保護」和「Auth 的連動」，不放商業規則：

- RLS policy、欄位層級的 grant（現有的不變）。
- `workspaces_guard`（封存保護、不能改 owner）、profile 的時區與寄送時間檢查。
- `handle_new_user`：帳號是 Supabase Auth 建的，應用程式插不進那個時間點。
- `updated_at` trigger（phase_1.md 已決定）。
- 新的子資料表一樣用 `is_workspace_owner`／`is_workspace_writable` 寫 RLS，封存的 workspace 寫入在 DB 層也會被擋。

## 4. 第二段：應募一覽

### 資料表

依 phase_1.md 第 10 節，補上這次決定的細節：

- `applications`：
  - `company` 必填（trim 後 1–200 字）；其他文字欄位可空字串，長度上限由 builder 決定合理值（`memo`、`posting_text` 要能放長文）。
  - `priority`：`high`／`normal`／`low`，預設 `normal`。
  - `status_option_id` 必填，外鍵指向 `status_options`，**`on delete restrict`**（刪除選項前必須先把應募改派，見下方）。
  - `stage smallint not null`（0–4）。
  - `source_type`：`manual`／`url`／`pdf`／`csv`，這次只會用到 `manual`。
  - `applied_on date` 可空。
  - `created_at`、`updated_at`（trigger 維護）。
  - 索引：`(workspace_id)`。
- `status_changes`：`application_id` 外鍵 `on delete cascade`；`from_label` 可空（CSV 匯入用）。
- `saved_views`：每個 workspace 一筆（`workspace_id` 為主鍵），`filters`、`sort`、`columns` 為 jsonb。

### 商業規則（都在 TS，在同一個 `withUser` 交易裡完成）

- **新增應募**：進捗為該 workspace `sort_order` 最小的選項（預設就是「未応募」）；`stage` = 該選項的 stage，null 則為 0。不寫變更紀錄。
- **改進捗**（行內編輯、批次、刪除選項時改派，三處共用同一個函式）：
  1. 新 stage = 新選項的 stage；新選項的 stage 是 null（沿用前一個）時，保留原本的 stage。
  2. 寫一筆 `status_changes`（改變前與改變後的選項名稱）。改成同一個選項時不寫。
  3. **応募日自動填入**：`applied_on` 是空的，而且新 stage ≥ 1，就填入使用者時區的今天。已經有值就不覆蓋。
- **進捗選項編輯**（workspace 設定頁）：
  - 可以改名、改顏色、改到達階段、新增、拖曳或上下移動排序、刪除。
  - 改選項的到達階段時，**不回頭改**已經在用這個選項的應募的 stage（stage 是「改進捗當下」決定的），只影響之後改成這個選項的應募。使用者判斷這個設定很少會動，不值得多做重算（見第 6 節）。到達階段的下拉選單旁加一行小字說明這件事（builder 的判斷）。
  - 刪除沒有被使用的選項：直接刪。
  - 刪除正在使用的選項：要求選一個改派目標，在同一筆交易裡把那些應募逐筆走「改進捗」的流程，再刪除選項。
  - 至少要保留一個選項。
- **封存的 workspace**：列表和設定都變唯讀（不顯示編輯控制項），server action 用 `ensureWritable` 拒絕，DB 也會擋。

### 畫面

```
┌ 総応募数 12 ┐┌ 面接獲得 5 ┐┌ 最終面接 2 ┐┌ 内定 1 ┐
│             ││ 42%        ││ 17%        ││ 8%     │
🔍 検索    ＋Filter   [進捗: 書類審査中 ×] [面接以上 ×]     Reset  Save  ⚙列
☐ │ 会社              │ 職種               │ 業界 │ 順位  │ 進捗             │ 更新日     │ メモ
☐ │ 📄 株式会社天地人   │ Frontend Engineer↗ │ 衛星 │ ●普通 │ ●書類審査不合格   │ 2026/09/12 │
＋ 新規
```

- 維持現在的淺色主題，只參考截圖的版面與密度。
- **職種**：有求人 URL 時顯示成連結（另開分頁），沒有就是一般文字。
- **会社**：點擊開啟詳細側欄（`?app=<id>`，可以直接用網址打開）。
- 列表用 TanStack Table。server component 用 `withUser` 一次讀出這個 workspace 的應募、進捗選項和儲存的檢視，交給 client 元件；篩選、排序、搜尋、統計都在瀏覽器端算。
- **行內編輯**：每改一格就呼叫 server action 存一次；畫面先更新，失敗時還原並顯示錯誤。
- **統計卡片**：數字由目前載入的資料即時計算（不受篩選影響，永遠是整個 workspace 的數字）。點卡片會加上一個「到達階段 ≥ N」的篩選標籤（例如「面接以上」），可以像其他篩選一樣移除。
- **Save／Reset**：Save 把目前的篩選、排序、欄位顯示與欄寬存到 `saved_views`；Reset 回到上次儲存的狀態（沒有儲存過就回到預設）。搜尋框不儲存。
- **批次操作**：勾選後出現工具列：改進捗、改順位、刪除（刪除要再確認一次）。
- **詳細側欄**：全部欄位（可編輯）、進捗變更紀錄（新的在上）、求人原文（唯讀）、刪除按鈕（要確認）。面試清單留到行事曆的計畫。
- 預設隱藏的欄位：求人 URL、応募日、勤務地、年収、応募経路（「次回面接」等面試資料表建好後再加）。

## 5. 留給 builder 決定

- Drizzle schema 檔案的位置與命名、`withUser` 的確切型別簽名。
- 文字欄位的長度上限（`company` 以外）。
- 欄寬調整、拖曳排序用的套件（盡量少裝；能用 TanStack Table 內建的就用內建）。
- 樂觀更新的實作方式（`useOptimistic` 或自己管 state）。
- 進捗標籤的配色對照（`status_options.color` 存 Tailwind 色名）。
- 第一段的計畫要包含：改完後用腳本重新驗證之前確認過的事項（兩個帳號互相看不到、封存保護、刪除帳號的連帶刪除），以及「忘了包 `withUser` 的查詢會失敗」。

## 6. 已確認與判斷

**使用者決定**

- 改進捗選項的到達階段時，已經在用的應募不重算 stage（考慮過「一起重算」和「每次詢問」；使用者認為這個設定很少變動，先不做）。之後如果發現常需要修正，再加「一起更新」的選項。

**builder 的判斷（審查後補上，可以推翻）**

- `applications.status_option_id` 必須屬於同一個 workspace：server action 檢查，DB 也加限制（複合外鍵或 trigger 擇一）。
- 新資料表沿用現有做法：撤銷 `anon` 的權限，`authenticated` 只給需要的欄位權限。
- `drizzle-kit pull` 用本機的管理者連線執行（`app_server` 沒有權限讀資料表結構），只在開發時用。
- 封存的 workspace 不能 Save 檢視（`saved_views` 也是寫入，遵守「封存後拒絕所有寫入」），但可以在畫面上暫時篩選、排序。
