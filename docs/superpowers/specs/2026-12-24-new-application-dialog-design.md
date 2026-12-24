# 新增應募改成工具列的 popup 設計

Issue：#25

## 目的

現在新增應募要捲到列表最下方，在「＋ 新規」輸入会社名按 Enter，等這一列寫進 DB 後，再一格一格補其他欄位。想一次記下完整的應募（会社、職種、URL、進捗等）時很麻煩。

這次把新增移到列表上方的工具列：點「＋ 新規」打開 popup，一次填好会社和詳細資料後送出。

### 取代以前文件的地方（舊文件不改）

- `2026-12-06-direct-db-and-applications-design.md` 與 `plans/2026-12-06-applications-list.md` Task 4 的「列表最下方＋ 新規、只輸入会社名」：改成本文件的 popup。
- `phase_1.md` 第 4 節「CSV 匯入時寫入一筆（改變前為空白）」：改成 **新增應募和 CSV 匯入都不寫入變更紀錄**，直接套用當時的進捗。已經寫入的舊紀錄保留。

## 目標

- 工具列有「＋ 新規」按鈕，點了打開 popup；封存的 workspace 不顯示。
- popup 可以填：会社（必填）、職種、進捗、順位、業界、求人 URL、応募日、勤務地、年収、応募経路、メモ。
- 進捗預設為 `sort_order` 最小的選項（預設是「未応募」），可以改；不論選哪個都**不寫變更紀錄**。
- 送出成功：關閉 popup、新的列加入列表、顯示 success notice。
- 移除列表最下方的「＋ 新規」與兩段式新增。
- CSV 匯入不再寫 `status_changes`。

## 不做的事

- popup 裡不能新增行程：行程要有應募才有（agent 面談除外），建好後在詳細側欄或行事曆加。
- 不保留「只打会社名按 Enter」的快速新增（使用者決定）。
- popup 不編輯求人原文（`posting_text`），維持只由匯入寫入。
- 不刪除既有的「（空）→ 進捗」紀錄，`status_changes.from_label` 維持可為 null，不做 migration。

## 做法

| 做法 | 結果 |
|---|---|
| **A. 擴充 `createApplication`，一次交易寫入全部欄位** | **採用**。只呼叫一次 server，全部成功或全部不寫，不產生變更紀錄 |
| B. 前端依序呼叫 `createApplication` → `updateApplication` → `changeStatus` | 不採用：實質仍是兩段式，中途失敗會留下半成品；`changeStatus` 一定寫變更紀錄，違反「不算第一次變更」 |

## 規則

### `createApplication(workspaceId, input)`

- `input` 的欄位：`company` 必填；其他同 `applicationPatchSchema`（`jobTitle`、`industry`、`priority`、`memo`、`jobUrl`、`appliedOn`、`location`、`salary`、`sourceOptionId`）皆選填，另加選填的 `statusOptionId`。驗證規則（長度、URL、日期）與行內編輯相同。
- 進捗：有給 `statusOptionId` 就用它，沒給就用 `sort_order` 最小的選項。stage = 該選項的 stage，null 則為 0。
- 指定的進捗或応募経路不屬於這個 workspace：由複合外鍵擋下，回傳 `optionNotFound`（現有的 `toError` 已處理 23503）。
- 応募日：有填就用填的值；沒填且 stage ≥ 1 時填使用者時區的今天；否則為 null。
- 不寫 `status_changes`。
- 封存的 workspace 拒絕（現有的 `writableWorkspace`）。

### CSV 匯入

- `src/lib/csv-import/actions.ts` 移除寫入 `status_changes` 的部分，其餘不變。

### 畫面

```
🔍 検索  ＋Filter  …        Reset  Save  ⚙列  CSV インポート  ＋ 新規
```

```
┌ 応募を追加 ──────────────────────────┐
│ 会社 *      [                      ] │
│ 職種        [                      ] │
│ 進捗        [● 未応募          ▾]    │
│ 順位        [● 普通            ▾]    │
│ 業界 / 求人 URL / 応募日 / 勤務地 /   │
│ 年収 / 応募経路 / メモ                │
│                     [キャンセル] [追加] │
└──────────────────────────────────────┘
```

- 表單是一般的受控表單，按「追加」才送出（同 `calendar/event-form-dialog.tsx`）；外框同 `ImportDialog`。✕、Esc、キャンセル 關閉；點遮罩不關（同行程表單，避免丟掉輸入）；選單開著時 Esc 只關選單；送出中不能關。
- 会社空白時不能送出；server 回傳錯誤時顯示在 popup 內的按鈕旁邊，popup 不關，已填的內容保留。
- 成功後的 notice 用現有的 `setNotice`（工具列下方、3 秒消失）：「〇〇 を追加しました。」；新的列被目前的篩選擋住時，補一句說明它不在目前的顯示裡。
- 移除 `NewRow` 與 `ApplicationsTable` 的 `footer` prop。

## 測試

- db（`tests/db/applications.test.ts`）：帶完整欄位新增；指定進捗時 stage 與応募日的規則；不寫變更紀錄；別的 workspace 的進捗或応募経路被拒；URL 等驗證錯誤。
- db（`tests/db/csv-import.test.ts`）：改成匯入後沒有變更紀錄。
- component：popup 的必填、送出、錯誤時保留內容。

## 留給 builder 決定

- popup 元件的檔名與位置、`createApplicationSchema` 如何沿用 `applicationPatchSchema`。
- 進捗、順位、応募経路用表格的 `BadgeSelect`／`SourceSelect`（若能當受控元件）或一般 select。
- 欄位排列、文案的確切用字（放在 `ja.ts`）。
- 是否把 `NewRow` 專用的文案（`newCompanyPlaceholder` 等）刪掉或改用。
