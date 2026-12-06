# 補上自動測試：設計

## 目的

到目前為止的驗證，都是在暫存資料夾裡寫一次性的腳本，透過 HTTP 打 dev server。這些腳本不在 repo 裡，重開機就可能消失，之後改程式也沒辦法重跑來抓 regression。

這一輪把最重要的保證變成能一直重跑的自動測試：資料隔離、封存保護、進捗規則，以及篩選、統計、檢視等純邏輯。

## 目標與非目標

**目標**
- `pnpm test` 一個指令跑完全部測試，本機幾十秒內完成。
- DB 與商業規則的整合測試：直接呼叫 server action 和規則函式，打本機 Supabase。
- 純函式的單元測試。
- 兩個浮動選單元件（`BadgeSelect`、`LinkCell`）的元件測試：固定它們的行為，並防止「選單要用 portal 放到 body」這個修法被改掉。
- 測試不會動到使用者手動測試用的資料。

**非目標（這一輪不做）**
- E2E（Playwright）：之後另開一輪，只放幾條關鍵流程。
- CI：要在 CI 裡跑 Supabase，之後再說。
- 其他 React 元件測試。

## 做法

考慮過的三種寫法：

| 做法 | 優點 | 缺點 |
| --- | --- | --- |
| A. 沿用現有腳本：透過 HTTP 打 dev server，讀 action manifest 呼叫 action | 最接近真實環境 | 要先開 dev server；依賴 `.next/dev` 內部檔案格式，Next 一升級就可能壞；慢 |
| **B. Vitest 直接 import server action，mock 掉「現在是誰」（採用）** | 不用 dev server；快；action 的權限檢查、驗證、交易、錯誤對照全部照實執行 | 要 mock 少數幾個依賴 Next request 的模組 |
| C. 只測規則函式（`applyStatusChange` 等），不測 action | 最單純 | 測不到 action 層的封存檢查、所有權檢查、錯誤訊息對照，而這些正是最重要的保證 |

採用 B。

## 架構

**工具**：Vitest（Next 16 文件推薦的工具之一）（`@/` 用 Vite 內建的 tsconfig paths 解析）；元件測試另用 jsdom、`@testing-library/react`、`@testing-library/user-event`、`@vitejs/plugin-react`。

**三個 Vitest project**

| project | 位置 | 環境 | 說明 |
| --- | --- | --- | --- |
| `unit` | `src/**/*.test.ts`（和被測的檔案放在一起） | node | 純函式，不需要 DB |
| `db` | `tests/db/*.test.ts` | node | 需要本機 Supabase；檔案依序執行，避免連線數過多 |
| `component` | `src/**/*.test.tsx` | jsdom | 只有兩個浮動選單元件 |

**指令**
- `pnpm test`：三個 project 都跑。
- `pnpm test:unit`：只跑 unit 和 component（不需要 Supabase）。

**db 測試怎麼跑 server action**

server action 依賴 Next 的 request（cookies），在 Vitest 裡要替換成測試用的版本：

| 模組 | 處理方式 |
| --- | --- |
| `@/lib/auth/require-user` | mock：回傳「目前的測試使用者」，由測試用 `actAs(user)` 切換 |
| `next/cache` 的 `revalidatePath` | mock：不做事 |
| `server-only` | 指向空模組 |
| `next/navigation` 的 `notFound`、`redirect` | 不 mock：它們會丟出可辨識的錯誤，測試可以斷言 |

`withUser` 本身不 mock，照實執行：開交易、設定 `request.jwt.claims`、`set local role authenticated`，所以 RLS 會真的生效。

**測試資料**
- 每個測試檔案在 `beforeAll` 用 Supabase Admin API 建自己的測試使用者（email 用 `*@test.invalid`），在 `afterAll` 刪除。cascade 會一併刪掉 workspace、應募等資料。
- 不做 `db reset`，不影響手動測試的資料。
- 需要繞過 RLS 的準備或檢查（例如直接插入 CSV 匯入的資料、確認 DB 裡的實際值），用 `DATABASE_ADMIN_URL` 的連線。
- 環境變數由 Vitest 的 setup 檔讀 `.env.local`。Supabase 沒開時，第一個測試就給出明確的錯誤訊息。

**共用 helper**（`tests/helpers/`）
- `createTestUser()`、`deleteTestUser()`
- `actAs(user)`：切換 mock 的 `requireUser`
- `admin`：管理者連線（postgres.js tagged template）
- `makeWorkspace(user, options?)`：建立 workspace 和預設進捗選項

## 測試範圍

**db（整合）**

| 檔案 | 內容 |
| --- | --- |
| `isolation.test.ts` | 不經過 `withUser` 會 permission denied；A 看不到 B 的 workspace、應募、變更紀錄、檢視；拿 B 的 id 呼叫 A 的 action 會被拒絕，B 的資料不受影響 |
| `workspaces.test.ts` | 建立時一併寫入預設選項（同一筆交易）；封存後 action 回傳 `archivedReadOnly`；繞過 action 直接 update 也被 trigger 擋下；時區與寄送時間的錯誤訊息 |
| `applications.test.ts` | 新增、更新（含 `javascript:` 網址、空白会社）、改進捗（到達階段、沿用前一個、応募日自動填入、變更紀錄）、批次改進捗與順位、刪除；已刪除的選項回傳 `optionNotFound` |
| `status-options.test.ts` | 新增、改名、重名、排序、刪除未使用的選項、刪除使用中的選項並改派（階段與紀錄正確）、不能刪最後一個、改到達階段不重算 |
| `views.test.ts` | `saveView` 的新增與覆寫、不合法的值被拒絕、封存時被拒絕；`loadApplicationsPage` 讀到壞掉的 JSON 仍回傳可用的檢視 |

**unit（純函式）**

| 檔案 | 內容 |
| --- | --- |
| `src/lib/applications/view.test.ts` | `computeStats`（phase_1 第 4 節的三種情境）、`filterRows`（OR／AND、搜尋、日期區間）、`viewKey` |
| `src/lib/applications/schemas.test.ts` | `parseViewState`（壞掉的 JSON、不存在的選項 id）、`applicationPatchSchema` |
| `src/lib/applications/format.test.ts` | Postgres 時間字串的解析、時區換日 |
| `src/lib/applications/table-features.test.ts` | 排序：null 的応募日排最後、文字不分大小寫、數字自然排序 |
| `src/lib/safe-call.test.ts` | 例外轉成 `{ ok: false }` |

**component（元件）**

| 檔案 | 內容 |
| --- | --- |
| `applications/cells.test.tsx` | `BadgeSelect`：點擊打開、選單渲染在 `document.body` 底下而不在儲存格裡、選取呼叫 `onChange`、選目前的值不呼叫、Esc 與點外面關閉、唯讀時沒有按鈕。`LinkCell`：有 URL 時顯示連結、✎ 打開小視窗、兩欄一起存、`javascript:` 網址顯示錯誤且不呼叫 `onSave`、Esc 取消 |

限制：jsdom 不做排版，抓不到「被 overflow 裁掉」這類 CSS 問題本身；這組測試保護的是 portal 結構和互動行為。實際的顯示問題留給之後的 E2E。

## 留給實作的決定

- 各測試的細節與命名。
- 暫存資料夾裡現有腳本的哪些斷言值得搬過來。原則上上表都要涵蓋，重複的可以合併。
- 搬完、全部通過後，暫存腳本就不再需要。
