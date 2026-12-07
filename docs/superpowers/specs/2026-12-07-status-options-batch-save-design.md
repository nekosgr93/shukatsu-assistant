# 進捗選項編輯：一次儲存、獨立頁面：設計

對應 issue #7。

## 目的

- 現在的編輯器每改一次（改名、階段、顏色、↑↓、刪除、新增）就呼叫一次 server action。使用者希望改完按一次「保存」才送出，不浪費頻寬。
- 編輯器埋在 workspace 設定頁裡，不好找。使用者希望移到獨立的頁面。

## 目標與非目標

**目標**
- 左側導覽在「ワークスペース設定」旁加一項「進捗の選択肢」，頁面 `/workspaces/[workspaceId]/status-options`。workspace 設定頁移除這個區塊。
- 在畫面上做完所有修改（新增、改名、階段、顏色、排序、刪除）後，按「保存」一次送出；一筆交易寫入，任何一步失敗就整批不寫。
- 使用中的選項不能刪除（使用者決定）。

**非目標**
- 刪除時改派應募（現有功能移除，見下）。
- 拖曳排序（維持 ↑↓）。
- 改到達階段時重算既有應募（維持現在的規則：只影響之後改成這個進捗的應募）。

## 與現在不同之處（使用者決定）

| 項目 | 現在 | 這次 |
| --- | --- | --- |
| 位置 | workspace 設定頁的一個區塊 | 獨立頁面，左側導覽一項 |
| 儲存 | 每個動作立即存檔 | 按「保存」一次送出 |
| 刪除使用中的選項 | 指定改派目標，應募一起改掉並寫變更紀錄 | 不能刪除；要先到列表把那些應募改到別的進捗（Filter＋批次操作） |

實作時一併更新 `phase_1.md`：
- 第 3 節「進捗選項」：「刪除正在使用的選項時，要指定把那些應募改成哪個選項」→「正在使用的選項不能刪除」；「在 workspace 設定中」→「在進捗選項頁」。
- 第 2 節 workspace「編輯」一列：拿掉「以及進捗選項」。
- 第 4 節「何時寫入變更紀錄」：拿掉「刪除選項時被重新指定進捗的應募」。
- 第 8 節畫面一覽：新增這一頁；Workspace 設定拿掉「進捗選項」。
- 第 12 節完成標準「進捗選項可以改名、新增、排序、刪除」維持不變。
- 外鍵註解（`supabase/migrations/20261208000001_applications.sql`）是既有 migration，不改。

## 做法

| 做法 | 優點 | 缺點 |
| --- | --- | --- |
| **A. 送出完整的最終清單＋刪除清單，伺服器比對（採用）** | 一個 action；驗證看整體（名稱重複、至少一個）；順序就是陣列順序 | 沒改的選項也會送（12 個選項約 1–2 KB，可忽略） |
| B. 分成 add／update／delete 三個陣列 | 只送有改的 | 排序表達不出來，要另外送 `order`，反而多一份 |
| C. 送操作紀錄，伺服器依序重播 | 可沿用現有 4 個 action 的邏輯 | 結果依賴操作順序，難驗證 |

使用者看過 B 後選回 A。因為使用中的選項不能刪除，刪除不需要指向新選項，新選項也就不需要暫時 key。

## Payload

```ts
type SaveStatusOptionsInput = {
  // 保存後的完整清單，陣列順序就是顯示順序
  options: Array<
    | { id: string; label: string; stage: number | null; color: string } // 既有
    | { label: string; stage: number | null; color: string }             // 新增（沒有 id）
  >;
  deleteIds: string[]; // 要刪除的既有選項
};
```

## 伺服器 `saveStatusOptions(workspaceId, input)`

順序：`getOwnedWorkspace` → `ensureWritable` → zod → `withUser` 一筆交易：

1. zod：每個選項 label trim 後 1〜50 字、stage 0〜4 或 null、color 在 `STATUS_COLORS`；`options` 至少 1 個（`lastOne`）；id 格式為 UUID。
2. 讀目前這個 workspace 的所有選項。`options` 裡的 id 加上 `deleteIds` 必須剛好等於目前的全部 id（不多、不少、不重複）；對不上 → `notFound`（「画面を再読み込みしてください」）。這也擋下其他 workspace 的 id。
3. label 不能重複（trim 後比較，含新增的）→ `duplicateLabel`。
4. 刪除：`deleteIds` 裡有應募在用的 → 新訊息 `inUseCannotDelete(label)`，整批拒絕。編輯中別的分頁把應募改成這個選項也會在這裡擋下；DB 的外鍵 `on delete restrict` 是最後一道保護。
5. 刪除 `deleteIds`。
6. 更新既有選項：先把 label 有變的選項改成暫時名稱（避免 A、B 互換時撞到 `unique (workspace_id, label)`），再一起寫入最終的 label、stage、color。
7. 新增沒有 id 的選項。
8. 依陣列順序重寫 `sort_order`（10、20、30…）。
9. `revalidatePath` 整個 workspace layout；回傳 `{ ok: true, options }`（依 sort_order），畫面用它重設成「已保存」。

現有的 `createStatusOption`、`updateStatusOption`、`moveStatusOption`、`deleteStatusOption` 移除，由這一個取代（沒有其他地方呼叫）。

## 畫面

- 頁面：標題「進捗の選択肢」、說明文、到達階段提示（沿用現有文字）。封存的 workspace 唯讀，不顯示保存列。
- 編輯器在瀏覽器端維護一份草稿清單；改名、階段、顏色、↑↓、新增都只改草稿。
- 刪除：使用中的選項，刪除按鈕停用並顯示「N 件で使用中のため削除できません」。沒在用的按刪除後，那一列標成「削除予定」（淡化、可按「元に戻す」）；新增尚未保存的選項按刪除直接從草稿拿掉。
- 有未保存的修改時，顯示「未保存の変更があります」和「保存」「変更を破棄」按鈕；沒有修改時「保存」停用。
- 保存失敗：錯誤顯示在頁面上，草稿保留，使用者可以修正後再按保存。
- 離開提醒：有未保存的修改時，關閉分頁、重新整理用 `beforeunload` 提示；點左側導覽或頁內連結離開時用 `window.confirm` 確認。

## 測試

| 種類 | 內容 |
| --- | --- |
| db（取代現有 `tests/db/status-options.test.ts` 的內容） | 一次保存新增＋改名＋改階段＋改顏色＋排序＋刪除，結果正確；A、B 名稱互換成功；名稱重複被拒絕且什麼都沒寫；刪除使用中的選項被拒絕且什麼都沒寫；清單漏了一個 id／多了別的 workspace 的 id 被拒絕；全部刪光被拒絕；封存時被拒絕 |
| unit | 草稿與原始清單的比較（有沒有修改、產生 payload），如果抽成純函式 |
| component | 編輯器：改了東西才出現未保存提示；使用中的選項刪除按鈕停用；「変更を破棄」回到原狀 |

## 留給實作的決定

- 元件拆分、草稿的資料結構、檔名。
- 日文訊息措辭（加到 `src/messages/ja.ts`）。
- 頁內連結離開提醒的實作方式。

## 我（Claude）補上的決定

使用者可以推翻：
- 新頁面網址 `/workspaces/[workspaceId]/status-options`，導覽放在「ワークスペース設定」之前。
- 刪除採「削除予定」標記、可復原，保存時才生效。
- 有未保存修改時的離開提醒（`beforeunload`＋導覽確認）。
- 移除舊的 4 個 action。
- 其他分頁造成的不一致一律整批拒絕、請使用者重新載入，不嘗試合併。
