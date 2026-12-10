-- 同一個 workspace 的行程時間不能重疊（同一時間不可能面試兩家）。所有種類都算；
-- 首尾相接（A 結束 = B 開始）可以，所以用半開區間 [starts_at, ends_at)。
-- server action 會先檢查並告訴使用者撞到哪一筆；這個 constraint 擋住兩個分頁同時存檔的情況。
-- workspace_id 的 = 要用 GiST，需要 btree_gist。
create extension if not exists btree_gist with schema extensions;

alter table public.events
  add constraint events_no_overlap
  exclude using gist (workspace_id with =, tstzrange(starts_at, ends_at, '[)') with &&);
