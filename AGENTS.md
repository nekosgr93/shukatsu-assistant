<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## 測試

- `pnpm test`：全部（unit、db、component）。db 測試需要本機 Postgres：`docker compose up -d db`，第一次（或 migration 有新增時）再跑 `pnpm db:migrate`。
- `pnpm test:unit`：只跑 unit 和 component，不需要 DB。
- db 測試直接呼叫 server action，只會連本機（連線字串不是 localhost 就中止），測試使用者是 `*@test.invalid`，跑完會刪除，不會動到手動測試的資料。
- 寫法與範圍見 `docs/superpowers/specs/2026-12-06-testing-design.md`。
