-- 建立 workspace 改由 server 在 withUser 的交易裡處理（src/lib/workspaces/actions.ts），
-- 預設進捗選項搬到 src/lib/workspaces/defaults.ts。
drop function public.create_workspace(text, date, text);
