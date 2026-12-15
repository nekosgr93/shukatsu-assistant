-- migrate:up

-- 應募的來源（応募経路）選項：每個 workspace 一組，取代原本自由輸入的 applications.channel。
create table public.source_options (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  label        text not null check (length(btrim(label)) between 1 and 50),
  color        text not null,
  sort_order   int not null,
  unique (workspace_id, label),
  -- 給複合外鍵用：應募的來源必須是同一個 workspace 的選項。
  constraint source_options_workspace_id_id_key unique (workspace_id, id)
);

create index source_options_workspace_sort_idx on public.source_options (workspace_id, sort_order);

-- RLS：source_options（寫入只限未封存的 workspace），和 status_options 相同。
alter table public.source_options enable row level security;

create policy source_options_select on public.source_options
  for select to app_user
  using (public.is_workspace_owner(workspace_id));

create policy source_options_insert on public.source_options
  for insert to app_user
  with check (public.is_workspace_writable(workspace_id));

create policy source_options_update on public.source_options
  for update to app_user
  using (public.is_workspace_writable(workspace_id))
  with check (public.is_workspace_writable(workspace_id));

create policy source_options_delete on public.source_options
  for delete to app_user
  using (public.is_workspace_writable(workspace_id));

revoke all on public.source_options from public;
grant select, insert, update, delete on public.source_options to app_user;

-- 未設定 = null。刪除來源時只清空 source_option_id，workspace_id 不動。
alter table public.applications
  add column source_option_id uuid,
  add constraint applications_source_option_fkey
    foreign key (workspace_id, source_option_id)
    references public.source_options (workspace_id, id) on delete set null (source_option_id);

-- 欄位層級的 update 權限（和 baseline 一樣）：channel 跟著欄位刪掉，source_option_id 要另外授權。
grant update (source_option_id) on public.applications to app_user;

alter table public.applications drop column channel;

-- migrate:down

alter table public.applications
  add column channel text not null default '' check (length(channel) <= 100);
grant update (channel) on public.applications to app_user;
alter table public.applications drop column source_option_id;
drop table public.source_options;
