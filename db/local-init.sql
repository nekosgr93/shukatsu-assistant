-- 只在本機 Docker 的 Postgres 第一次啟動時執行（docker-compose.yml）。
-- 先建立有密碼、可登入的 app_server；起點 migration 看到它已存在就不再建立。
-- Neon 上由 migration 建立（nologin），密碼在 SQL Editor 手動設定。
create role app_server noinherit login password 'app_server_local';
