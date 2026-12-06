-- server 直連用的角色：本身沒有任何資料表權限，只能切換成 authenticated（RLS 生效）。
-- noinherit：不切換角色就拿不到 authenticated 的權限，忘了包 withUser 的查詢會直接失敗。
-- 登入密碼不寫在 migration：本機由 seed.sql 設定，正式環境在 dashboard 手動設定。
create role app_server noinherit nologin;
grant authenticated to app_server;
