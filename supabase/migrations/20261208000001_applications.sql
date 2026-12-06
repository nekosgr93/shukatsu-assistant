-- 應募、進捗變更紀錄、儲存的檢視。
-- 商業規則（stage 計算、變更紀錄、応募日自動填入）在 server 端（src/lib/applications/rules.ts）；
-- 這裡只放資料一致性的保護：外鍵、check、RLS、updated_at。

-- 給複合外鍵用：應募的進捗必須是同一個 workspace 的選項。
alter table public.status_options
  add constraint status_options_workspace_id_id_key unique (workspace_id, id);

create table public.applications (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces (id) on delete cascade,
  company          text not null check (length(btrim(company)) between 1 and 200),
  job_title        text not null default '' check (length(job_title) <= 200),
  industry         text not null default '' check (length(industry) <= 100),
  priority         text not null default 'normal' check (priority in ('high', 'normal', 'low')),
  status_option_id uuid not null,
  stage            smallint not null check (stage between 0 and 4),
  memo             text not null default '' check (length(memo) <= 5000),
  job_url          text not null default ''
                   check (length(job_url) <= 2000 and (job_url = '' or job_url ~* '^https?://')),
  applied_on       date,
  location         text not null default '' check (length(location) <= 200),
  salary           text not null default '' check (length(salary) <= 100),
  channel          text not null default '' check (length(channel) <= 100),
  source_type      text not null default 'manual' check (source_type in ('manual', 'url', 'pdf', 'csv')),
  posting_text     text not null default '' check (length(posting_text) <= 100000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- 刪除正在使用的選項前，必須先把應募改派到其他選項。
  foreign key (workspace_id, status_option_id)
    references public.status_options (workspace_id, id) on delete restrict
);

create index applications_workspace_idx on public.applications (workspace_id);

-- 進捗變更紀錄：直接存選項名稱，選項之後改名或刪除，紀錄仍顯示當時的名稱。
create table public.status_changes (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  from_label     text,
  to_label       text not null,
  changed_at     timestamptz not null default now()
);

create index status_changes_application_idx on public.status_changes (application_id, changed_at desc);

-- 每個 workspace 一個預設檢視。
create table public.saved_views (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  filters      jsonb not null default '{}',
  sort         jsonb not null default '[]',
  columns      jsonb not null default '{}',
  updated_at   timestamptz not null default now()
);

-- updated_at 由 DB 維護（phase_1.md 第 10 節）。面試資料表建好後，面試的增刪改也要更新應募的 updated_at。
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.set_updated_at() from public, anon, authenticated;

create trigger applications_set_updated_at
  before update on public.applications
  for each row execute function public.set_updated_at();

create trigger saved_views_set_updated_at
  before update on public.saved_views
  for each row execute function public.set_updated_at();

-- RLS：applications（寫入只限未封存的 workspace）
alter table public.applications enable row level security;

create policy applications_select on public.applications
  for select to authenticated
  using (public.is_workspace_owner(workspace_id));

create policy applications_insert on public.applications
  for insert to authenticated
  with check (public.is_workspace_writable(workspace_id));

create policy applications_update on public.applications
  for update to authenticated
  using (public.is_workspace_writable(workspace_id))
  with check (public.is_workspace_writable(workspace_id));

create policy applications_delete on public.applications
  for delete to authenticated
  using (public.is_workspace_writable(workspace_id));

revoke all on public.applications from anon, authenticated;
grant select, insert, delete on public.applications to authenticated;
grant update (
  company, job_title, industry, priority, status_option_id, stage, memo,
  job_url, applied_on, location, salary, channel
) on public.applications to authenticated;

-- RLS：status_changes（只能新增和讀取，不能修改或單獨刪除）
alter table public.status_changes enable row level security;

create policy status_changes_select on public.status_changes
  for select to authenticated
  using (exists (
    select 1 from public.applications a
    where a.id = application_id and public.is_workspace_owner(a.workspace_id)
  ));

create policy status_changes_insert on public.status_changes
  for insert to authenticated
  with check (exists (
    select 1 from public.applications a
    where a.id = application_id and public.is_workspace_writable(a.workspace_id)
  ));

revoke all on public.status_changes from anon, authenticated;
grant select, insert on public.status_changes to authenticated;

-- RLS：saved_views
alter table public.saved_views enable row level security;

create policy saved_views_select on public.saved_views
  for select to authenticated
  using (public.is_workspace_owner(workspace_id));

create policy saved_views_insert on public.saved_views
  for insert to authenticated
  with check (public.is_workspace_writable(workspace_id));

create policy saved_views_update on public.saved_views
  for update to authenticated
  using (public.is_workspace_writable(workspace_id))
  with check (public.is_workspace_writable(workspace_id));

revoke all on public.saved_views from anon, authenticated;
grant select, insert on public.saved_views to authenticated;
grant update (filters, sort, columns) on public.saved_views to authenticated;
