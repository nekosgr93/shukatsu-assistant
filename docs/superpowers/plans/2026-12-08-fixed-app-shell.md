# 版面固定（頂部橫條＋左側導覽）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 電腦版（`md` 以上）頂部橫條、左側導覽、封存橫幅固定，只有內容區自己捲動；手機版不變。

**Architecture:** 只改兩個 layout 與 sidebar 的 Tailwind class：外框固定為視窗高度並隱藏整頁捲動，內容區 `overflow-y-auto`。新增的 class 一律帶 `md:` 前綴（`shrink-0` 這類對手機版沒有影響的除外）。

**Tech Stack:** Next.js 16 App Router、Tailwind CSS。

**Spec:** `docs/superpowers/specs/2026-12-08-fixed-app-shell-design.md`

## Global Constraints

- 只處理 `md` 以上；手機版維持整頁捲動。
- 上一頁時回到原本捲動位置：不處理（使用者決定）。
- 不寫自動測試（jsdom 不計算版面）；以 `pnpm build` 與使用者手動確認代替。
- dev server：自己檢查時可以開，檢查完關掉；人工確認交給使用者。

## Review Focus

1. **換頁後內容沒有回到最上面**：捲動的不再是視窗，Next.js 換頁的捲動處理要確認仍然有效。若無效，在 workspace layout 加一個 client 元件，`usePathname()` 改變時把 `<main>` 的 `scrollTop` 設為 0（記為 Ruling）。
2. **巢狀捲動**：`(app)/layout.tsx` 的 children 區塊（給個人設定用）和 workspace 的 `<main>` 都可捲動；workspace 頁面不能出現兩條捲軸。
3. **保存列**：進捗選項頁的 `sticky bottom-0` 要貼在內容區底部。
4. **左側導覽變長**：導覽自己捲動，不把整個版面撐高。
5. **手機寬度**：縮到 `md` 以下時和改之前完全一樣。

---

### Task 1: 固定版面

**Files:**
- Modify: `src/app/(app)/layout.tsx`
- Modify: `src/app/(app)/workspaces/[workspaceId]/layout.tsx`
- Modify: `src/components/app-shell/sidebar.tsx`
- Modify: `phase_1.md`（第 8 節畫面一覽前加一句版面說明）

**Interfaces:** 無（純版面）。

class 變更（現有 class 保留，只列新增的）：

| 位置 | 新增 |
| --- | --- |
| `(app)/layout.tsx` 外框 `div` | `md:h-screen md:overflow-hidden` |
| `(app)/layout.tsx` `<header>` | `shrink-0` |
| `(app)/layout.tsx` children 區塊 | `md:overflow-y-auto` |
| workspace layout 外層 `div` | `md:min-h-0` |
| `sidebar.tsx` `<aside>` | `md:overflow-y-auto` |
| workspace layout 內容欄 `div` | `md:min-h-0` |
| workspace layout 封存橫幅 `<p>` | `shrink-0` |
| workspace layout `<main>` | `md:overflow-y-auto` |

- [x] **Step 1: 改 class**（照上表）並更新兩個 layout 檔開頭的註解（說明電腦版只有內容區捲動）。
- [x] **Step 2: 在 `phase_1.md` 第 8 節表格前加一句**：「電腦版的頂部橫條、左側導覽固定，只有內容區捲動；手機版整頁捲動。」
- [x] **Step 3: 檢查**：`pnpm exec tsc --noEmit`、`pnpm lint`、`pnpm test`、`pnpm build` 全部通過。
- [x] **Step 4: 自己確認 Review Focus 1**（dev server：已開就用使用者的，否則自己開、檢查完關掉）：在應募列表捲到下面後點左側導覽換頁，新頁面的內容在最上面。無效時照 Review Focus 1 的方式補上並記為 Ruling。
- [x] **Step 5: 手動確認交給使用者**：spec「確認項目」全部。
- [x] **Step 6: Commit** `feat(layout): keep the header and sidebar fixed on desktop (#10)`

實作差異：
- 側邊欄的 `md:overflow-y-auto` 改放在 `<nav>`（`<aside>` 改成 `md:flex md:flex-col`）：放在 `<aside>` 會裁掉 workspace 切換的下拉面板（面板比側邊欄寬）。
- Review Focus 1 採用備案：Next.js 換頁的捲動處理在頁面頂端仍在視窗內時不捲、否則用 `scrollIntoView`（會切掉 `<main>` 上方 24px 留白）。新增 `src/components/app-shell/scroll-area.tsx`（`ScrollArea`，pathname 改變時 `scrollTop = 0`，只改 query 時不動），用在 `<main>` 與 `(app)/layout.tsx` 的 children 區塊，並加了 component 測試。
- `phase_1.md` 第 8 節：版面說明併入原本的導覽說明那一句，並補上 PR #9 漏掉的「進捗選項」。
- Step 4 以閱讀 `node_modules/next/dist/client/components/layout-router.js` 的捲動邏輯確認（沒有開 dev server）；Step 5 手動確認交給使用者。
