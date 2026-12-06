-- 只在本機 `supabase db reset` 時執行。正式環境的 app_server 密碼在 dashboard 手動設定。
alter role app_server with login password 'app_server_local';
