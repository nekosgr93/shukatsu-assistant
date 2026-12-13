# 転職管理

## 本機開發

需要 Docker 和 pnpm。

1. 複製 `.env.example` 成 `.env.local`，`BETTER_AUTH_SECRET` 用 `openssl rand -base64 32` 產生。
2. 啟動 DB 並套用 migration：

   ```bash
   docker compose up -d db
   pnpm db:migrate
   ```

3. 設定 Google 登入（登入只有 Google，本機開發也需要）：
   1. 在 [Google Cloud Console](https://console.cloud.google.com/) 建立專案。
   2. 「Google Auth Platform」設定 OAuth 同意畫面：User type 選 External，scope 只要 `openid`、`email`、`profile`。發布狀態維持 Testing 的話，把自己的 Google 帳號加為 test user。
   3. 「Clients」建立 OAuth client：類型選 Web application，Authorized redirect URI 加上 `http://localhost:3000/api/auth/callback/google`（部署後再加正式環境的網址）。
   4. 把 Client ID 和 Client secret 填進 `.env.local` 的 `GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET`。
4. `pnpm dev`，打開 http://localhost:3000 。

DB 要重來時：`docker compose down -v && docker compose up -d db && pnpm db:migrate`。

測試見 `AGENTS.md`。

## 正式環境（Neon）

1. 建立 Neon 專案（Postgres 17）。
2. 用擁有者角色、**非 pooled**（host 沒有 `-pooler`）的連線字串套用 migration（只在 shell 裡設定，不要寫進 `.env.local`）。pooled 連線經過 PgBouncer，跑 migration 可能出問題：

   ```bash
   DATABASE_ADMIN_URL='postgresql://...' pnpm exec dbmate -e DATABASE_ADMIN_URL --no-dump-schema migrate
   ```

3. 在 Neon 的 SQL Editor 設定 app 用的角色的密碼：`alter role app_server login password '<隨機產生的長密碼>';`
4. app 的 `DATABASE_URL` 用 `app_server` 和 Neon 的 pooled 連線字串。

---

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
