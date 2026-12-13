-- migrate:up

-- 起點 migration：合併 Supabase 時期的 10 個 migration（歷史見 git），改成不依賴 Supabase。
-- 用管理者連線執行（pnpm db:migrate）。表格的擁有者是管理者，app 用的角色不是擁有者，RLS 才會生效。

-- ============================================================
-- 角色
-- ============================================================

-- app_user：登入者的身分。withUser（src/lib/db/index.ts）在交易裡 set local role app_user，
-- 並用 set_config('app.user_id', ..., true) 告訴 DB 目前是誰。所有應用資料表的權限都給這個角色。
create role app_user nologin;

-- app_server：server 直連用的角色。noinherit：不切換成 app_user 就拿不到應用資料表的權限，
-- 忘了包 withUser 的查詢會直接失敗。只直接擁有 auth 表格的權限（見下方）。
-- 本機由 db/local-init.sql 先建立（含密碼）；Neon 上由這裡建立，密碼在 SQL Editor 手動設定。
do $$
begin
  if not exists (select from pg_catalog.pg_roles where rolname = 'app_server') then
    create role app_server noinherit nologin;
  end if;
end;
$$;

grant app_user to app_server;

-- ============================================================
-- 目前登入者
-- ============================================================

create schema app;

-- withUser 設定的使用者 id。沒有設定時回傳 null（policy 的比較永遠不成立，什麼都查不到）。
-- nullif：同一條連線用過 set_config(..., true) 之後，交易結束時值會變回空字串而不是 null。
-- policy 裡寫成 (select app.current_user_id())，每次查詢只算一次。
create function app.current_user_id()
returns text
language sql
stable
as $$
  select nullif(current_setting('app.user_id', true), '')
$$;

revoke all on schema app from public;
grant usage on schema app to app_user;
revoke execute on function app.current_user_id() from public;
grant execute on function app.current_user_id() to app_user;

-- ============================================================
-- Better Auth 的表格（src/lib/auth/auth.ts）
-- ============================================================
-- 登入時還不知道是誰，沒辦法走 withUser，所以 app_server 直接有權限，不開 RLS。

create table public.users (
  id             text primary key,
  name           text not null,
  email          text not null unique,
  email_verified boolean not null default false,
  image          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table public.sessions (
  id         text primary key,
  user_id    text not null references public.users (id) on delete cascade,
  token      text not null unique,
  expires_at timestamptz not null,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index sessions_user_id_idx on public.sessions (user_id);

-- 登入方式：每個 Google 帳號一筆（provider_id = 'google'，account_id = Google 的使用者 id）。
create table public.accounts (
  id                       text primary key,
  user_id                  text not null references public.users (id) on delete cascade,
  account_id               text not null,
  provider_id              text not null,
  access_token             text,
  refresh_token            text,
  id_token                 text,
  access_token_expires_at  timestamptz,
  refresh_token_expires_at timestamptz,
  scope                    text,
  password                 text,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create index accounts_user_id_idx on public.accounts (user_id);

-- OAuth 流程中暫存的 state 等資料。
create table public.verifications (
  id         text primary key,
  identifier text not null,
  value      text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index verifications_identifier_idx on public.verifications (identifier);

grant select, insert, update, delete
  on public.users, public.sessions, public.accounts, public.verifications
  to app_server;

-- ============================================================
-- profiles：個人設定與彙整信設定
-- ============================================================

create table public.profiles (
  user_id        text primary key references public.users (id) on delete cascade,
  display_name   text not null default '' check (length(display_name) <= 50),
  notify_email   text not null,
  timezone       text not null default 'Asia/Tokyo',
  digest_enabled boolean not null default true,
  digest_time    time not null default '20:00',
  created_at     timestamptz not null default now(),
  -- 彙整信每 5 分鐘掃描一次，寄送時間只接受 5 分鐘單位（秒為 0）。
  constraint profiles_digest_time_check check (
    extract(second from digest_time) = 0
    and extract(minute from digest_time)::int % 5 = 0
  )
);

alter table public.profiles enable row level security;

-- 使用者只能讀、改自己的 profile；新增由 trigger 處理，刪除隨帳號 cascade。
create policy profiles_select_own on public.profiles
  for select to app_user
  using (user_id = (select app.current_user_id()));

create policy profiles_update_own on public.profiles
  for update to app_user
  using (user_id = (select app.current_user_id()))
  with check (user_id = (select app.current_user_id()));

revoke all on public.profiles from public;
grant select on public.profiles to app_user;
grant update (display_name, notify_email, timezone, digest_enabled, digest_time)
  on public.profiles to app_user;

-- users 新增時自動建立 profile（和新增 user 同一筆交易，不會有帳號卻沒有 profile）。
-- 顯示名稱用 Google 帳號的名字，沒有的話用 Email 的 @ 前面。
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, display_name, notify_email)
  values (
    new.id,
    left(coalesce(nullif(btrim(new.name), ''), split_part(new.email, '@', 1)), 50),
    new.email
  );
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public;

create trigger on_user_created
  after insert on public.users
  for each row execute function public.handle_new_user();

-- 時區必須是 PostgreSQL 認得的時區名稱：之後彙整信會在 SQL 裡用 at time zone 計算，
-- 一筆錯誤的時區會讓整個掃描查詢失敗，影響到所有使用者。
-- check constraint 不能查其他表，所以用 trigger 檢查。
create function public.profiles_validate_timezone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'invalid timezone: %', new.timezone using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke execute on function public.profiles_validate_timezone() from public;

create trigger profiles_validate_timezone
  before insert or update of timezone on public.profiles
  for each row execute function public.profiles_validate_timezone();

-- ============================================================
-- workspaces 與進捗選項
-- ============================================================

-- 一個 workspace 代表一次轉職活動。archived_at 有值就是封存（唯讀）。
create table public.workspaces (
  id          uuid primary key default gen_random_uuid(),
  owner_id    text not null references public.users (id) on delete cascade,
  name        text not null check (length(btrim(name)) between 1 and 100),
  started_on  date not null default ((now() at time zone 'Asia/Tokyo')::date),
  note        text not null default '' check (length(note) <= 2000),
  archived_at timestamptz,
  created_at  timestamptz not null default now()
);

create index workspaces_owner_created_idx on public.workspaces (owner_id, created_at desc);

-- 進捗選項。預設選項由 server 在建立 workspace 時寫入（src/lib/workspaces/defaults.ts）。
create table public.status_options (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  label        text not null check (length(btrim(label)) between 1 and 50),
  stage        smallint check (stage between 0 and 4),
  color        text not null,
  sort_order   int not null,
  unique (workspace_id, label),
  -- 給複合外鍵用：應募的進捗必須是同一個 workspace 的選項。
  constraint status_options_workspace_id_id_key unique (workspace_id, id)
);

create index status_options_workspace_sort_idx on public.status_options (workspace_id, sort_order);

comment on column public.status_options.stage is
  '到達階段：0 未応募、1 応募済、2 面接、3 最終面接、4 内定。'
  'null 代表「沿用前一個進捗的階段」：改成這個選項時不更新應募的 stage。';

-- 權限判斷用的共用函式。所有 workspace 子資料表的 RLS 都用這兩個。
create function public.is_workspace_owner(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspaces w
    where w.id = ws and w.owner_id = (select app.current_user_id())
  );
$$;

create function public.is_workspace_writable(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspaces w
    where w.id = ws and w.owner_id = (select app.current_user_id()) and w.archived_at is null
  );
$$;

revoke execute on function public.is_workspace_owner(uuid) from public;
revoke execute on function public.is_workspace_writable(uuid) from public;
grant execute on function public.is_workspace_owner(uuid) to app_user;
grant execute on function public.is_workspace_writable(uuid) to app_user;

-- RLS：workspaces
alter table public.workspaces enable row level security;

create policy workspaces_select_own on public.workspaces
  for select to app_user
  using (owner_id = (select app.current_user_id()));

create policy workspaces_insert_own on public.workspaces
  for insert to app_user
  with check (owner_id = (select app.current_user_id()) and archived_at is null);

create policy workspaces_update_own on public.workspaces
  for update to app_user
  using (owner_id = (select app.current_user_id()))
  with check (owner_id = (select app.current_user_id()));

create policy workspaces_delete_own on public.workspaces
  for delete to app_user
  using (owner_id = (select app.current_user_id()));

revoke all on public.workspaces from public;
grant select, insert, delete on public.workspaces to app_user;
grant update (name, started_on, note, archived_at) on public.workspaces to app_user;

-- RLS：status_options（寫入只限未封存的 workspace）
alter table public.status_options enable row level security;

create policy status_options_select on public.status_options
  for select to app_user
  using (public.is_workspace_owner(workspace_id));

create policy status_options_insert on public.status_options
  for insert to app_user
  with check (public.is_workspace_writable(workspace_id));

create policy status_options_update on public.status_options
  for update to app_user
  using (public.is_workspace_writable(workspace_id))
  with check (public.is_workspace_writable(workspace_id));

create policy status_options_delete on public.status_options
  for delete to app_user
  using (public.is_workspace_writable(workspace_id));

revoke all on public.status_options from public;
grant select, insert, update, delete on public.status_options to app_user;

-- 封存保護：封存中只允許改 archived_at（取消封存），其他欄位一律拒絕；owner_id 永遠不能改。
create function public.workspaces_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.owner_id is distinct from old.owner_id
     or new.created_at is distinct from old.created_at then
    raise exception 'owner_id and created_at cannot be changed';
  end if;

  if old.archived_at is not null
     and (new.name, new.started_on, new.note)
         is distinct from (old.name, old.started_on, old.note) then
    raise exception 'workspace is archived';
  end if;

  return new;
end;
$$;

create trigger workspaces_guard
  before update on public.workspaces
  for each row execute function public.workspaces_guard();

-- ============================================================
-- 應募、進捗變更紀錄、儲存的檢視
-- ============================================================
-- 商業規則（stage 計算、變更紀錄、応募日自動填入）在 server 端（src/lib/applications/rules.ts）；
-- 這裡只放資料一致性的保護：外鍵、check、RLS、updated_at。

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
  posting_text     text not null default '' check (length(posting_text) <= 100000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- 刪除正在使用的選項前，必須先把應募改派到其他選項。
  foreign key (workspace_id, status_option_id)
    references public.status_options (workspace_id, id) on delete restrict,
  -- 給複合外鍵用：行程連結的應募必須是同一個 workspace 的。
  constraint applications_workspace_id_id_key unique (workspace_id, id)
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

-- updated_at 由 DB 維護（phase_1.md 第 10 節）。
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

revoke execute on function public.set_updated_at() from public;

create trigger applications_set_updated_at
  before update on public.applications
  for each row execute function public.set_updated_at();

create trigger saved_views_set_updated_at
  before update on public.saved_views
  for each row execute function public.set_updated_at();

-- RLS：applications（寫入只限未封存的 workspace）
alter table public.applications enable row level security;

create policy applications_select on public.applications
  for select to app_user
  using (public.is_workspace_owner(workspace_id));

create policy applications_insert on public.applications
  for insert to app_user
  with check (public.is_workspace_writable(workspace_id));

create policy applications_update on public.applications
  for update to app_user
  using (public.is_workspace_writable(workspace_id))
  with check (public.is_workspace_writable(workspace_id));

create policy applications_delete on public.applications
  for delete to app_user
  using (public.is_workspace_writable(workspace_id));

revoke all on public.applications from public;
grant select, insert, delete on public.applications to app_user;
grant update (
  company, job_title, industry, priority, status_option_id, stage, memo,
  job_url, applied_on, location, salary, channel
) on public.applications to app_user;

-- RLS：status_changes（只能新增和讀取，不能修改或單獨刪除）
alter table public.status_changes enable row level security;

create policy status_changes_select on public.status_changes
  for select to app_user
  using (exists (
    select 1 from public.applications a
    where a.id = application_id and public.is_workspace_owner(a.workspace_id)
  ));

create policy status_changes_insert on public.status_changes
  for insert to app_user
  with check (exists (
    select 1 from public.applications a
    where a.id = application_id and public.is_workspace_writable(a.workspace_id)
  ));

revoke all on public.status_changes from public;
grant select, insert on public.status_changes to app_user;

-- RLS：saved_views
alter table public.saved_views enable row level security;

create policy saved_views_select on public.saved_views
  for select to app_user
  using (public.is_workspace_owner(workspace_id));

create policy saved_views_insert on public.saved_views
  for insert to app_user
  with check (public.is_workspace_writable(workspace_id));

create policy saved_views_update on public.saved_views
  for update to app_user
  using (public.is_workspace_writable(workspace_id))
  with check (public.is_workspace_writable(workspace_id));

revoke all on public.saved_views from public;
grant select, insert on public.saved_views to app_user;
grant update (filters, sort, columns) on public.saved_views to app_user;

-- ============================================================
-- 行程（面試與エージェント面談）
-- ============================================================
-- 應募選填；時間以 UTC 存（timestamptz）。
-- 商業規則（時區轉換、進捗建議）在 server 端（src/lib/events/）；
-- 這裡只放資料一致性的保護：外鍵、check、RLS、updated_at、時間不重疊。

-- 時間不重疊的 exclusion constraint 要用 GiST 比較 workspace_id 的 =。
create extension if not exists btree_gist;

create table public.events (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces (id) on delete cascade,
  kind           text not null check (kind in ('casual', 'first', 'second', 'final', 'other', 'agent')),
  application_id uuid,
  counterpart    text not null default '' check (length(counterpart) <= 100),
  starts_at      timestamptz not null,
  ends_at        timestamptz not null,
  format         text check (format is null or format in ('online', 'onsite', 'phone')),
  location       text not null default '' check (length(location) <= 2000),
  note           text not null default '' check (length(note) <= 5000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (ends_at > starts_at),
  -- application_id 為 null 時不檢查（MATCH SIMPLE）。刪除應募時一併刪除它的行程。
  foreign key (workspace_id, application_id)
    references public.applications (workspace_id, id) on delete cascade,
  -- 同一個 workspace 的行程時間不能重疊（同一時間不可能面試兩家）。所有種類都算；
  -- 首尾相接（A 結束 = B 開始）可以，所以用半開區間 [starts_at, ends_at)。
  -- server action 會先檢查並告訴使用者撞到哪一筆；這個 constraint 擋住兩個分頁同時存檔的情況。
  constraint events_no_overlap
    exclude using gist (workspace_id with =, tstzrange(starts_at, ends_at, '[)') with &&)
);

create index events_workspace_starts_idx on public.events (workspace_id, starts_at);

create trigger events_set_updated_at
  before update on public.events
  for each row execute function public.set_updated_at();

-- RLS：寫入只限未封存的 workspace
alter table public.events enable row level security;

create policy events_select on public.events
  for select to app_user
  using (public.is_workspace_owner(workspace_id));

create policy events_insert on public.events
  for insert to app_user
  with check (public.is_workspace_writable(workspace_id));

create policy events_update on public.events
  for update to app_user
  using (public.is_workspace_writable(workspace_id))
  with check (public.is_workspace_writable(workspace_id));

create policy events_delete on public.events
  for delete to app_user
  using (public.is_workspace_writable(workspace_id));

revoke all on public.events from public;
grant select, insert, delete on public.events to app_user;
grant update (
  kind, application_id, counterpart, starts_at, ends_at, format, location, note
) on public.events to app_user;

-- 行程新增、修改、刪除時，更新連結的應募的 updated_at（phase_1.md 第 3 節「更新日」）。
-- app_user 沒有 applications.updated_at 的 update 權限，所以用 security definer；
-- 只更新和這筆行程同一個 workspace 的應募（行程本身已經過 RLS 檢查）。
create function public.touch_event_application()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and old.application_id is not null then
    update public.applications set updated_at = now()
    where id = old.application_id and workspace_id = old.workspace_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.application_id is not null
     and (tg_op = 'INSERT' or new.application_id is distinct from old.application_id) then
    update public.applications set updated_at = now()
    where id = new.application_id and workspace_id = new.workspace_id;
  end if;
  return null;
end;
$$;

revoke execute on function public.touch_event_application() from public;

create trigger events_touch_application
  after insert or update or delete on public.events
  for each row execute function public.touch_event_application();

-- migrate:down

-- 起點 migration 不提供 down。要重來的話，本機用 docker compose down -v 重建 DB。
