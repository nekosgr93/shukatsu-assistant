-- 一個 workspace 代表一次轉職活動。archived_at 有值就是封存（唯讀）。
create table public.workspaces (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  name        text not null check (length(btrim(name)) between 1 and 100),
  started_on  date not null default ((now() at time zone 'Asia/Tokyo')::date),
  note        text not null default '' check (length(note) <= 2000),
  archived_at timestamptz,
  created_at  timestamptz not null default now()
);

create index workspaces_owner_created_idx on public.workspaces (owner_id, created_at desc);

-- 進捗選項。
create table public.status_options (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  label        text not null check (length(btrim(label)) between 1 and 50),
  stage        smallint check (stage between 0 and 4),
  color        text not null,
  sort_order   int not null,
  unique (workspace_id, label)
);

create index status_options_workspace_sort_idx on public.status_options (workspace_id, sort_order);

comment on column public.status_options.stage is
  '到達階段：0 未応募、1 応募済、2 面接、3 最終面接、4 内定。'
  'null 代表「沿用前一個進捗的階段」：改成這個選項時不更新應募的 stage。';

-- 權限判斷用的共用函式。之後所有 workspace 子資料表的 RLS 都用這兩個。
create function public.is_workspace_owner(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspaces w
    where w.id = ws and w.owner_id = (select auth.uid())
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
    where w.id = ws and w.owner_id = (select auth.uid()) and w.archived_at is null
  );
$$;

revoke execute on function public.is_workspace_owner(uuid) from public, anon;
revoke execute on function public.is_workspace_writable(uuid) from public, anon;
grant execute on function public.is_workspace_owner(uuid) to authenticated;
grant execute on function public.is_workspace_writable(uuid) to authenticated;

-- RLS：workspaces
alter table public.workspaces enable row level security;

create policy workspaces_select_own on public.workspaces
  for select to authenticated
  using (owner_id = (select auth.uid()));

create policy workspaces_insert_own on public.workspaces
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and archived_at is null);

create policy workspaces_update_own on public.workspaces
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy workspaces_delete_own on public.workspaces
  for delete to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.workspaces from anon, authenticated;
grant select, insert, delete on public.workspaces to authenticated;
grant update (name, started_on, note, archived_at) on public.workspaces to authenticated;

-- RLS：status_options（寫入只限未封存的 workspace）
alter table public.status_options enable row level security;

create policy status_options_select on public.status_options
  for select to authenticated
  using (public.is_workspace_owner(workspace_id));

create policy status_options_insert on public.status_options
  for insert to authenticated
  with check (public.is_workspace_writable(workspace_id));

create policy status_options_update on public.status_options
  for update to authenticated
  using (public.is_workspace_writable(workspace_id))
  with check (public.is_workspace_writable(workspace_id));

create policy status_options_delete on public.status_options
  for delete to authenticated
  using (public.is_workspace_writable(workspace_id));

revoke all on public.status_options from anon, authenticated;
grant select, insert, update, delete on public.status_options to authenticated;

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

-- 建立 workspace 並帶入預設進捗選項（同一個交易）。
create function public.create_workspace(p_name text, p_started_on date, p_note text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id  uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  insert into public.workspaces (owner_id, name, started_on, note)
  values (
    v_uid,
    btrim(p_name),
    coalesce(p_started_on, (now() at time zone 'Asia/Tokyo')::date),
    coalesce(p_note, '')
  )
  returning id into v_id;

  insert into public.status_options (workspace_id, label, stage, color, sort_order)
  values
    (v_id, '未応募',         0,    'gray',   10),
    (v_id, '書類審査中',     1,    'blue',   20),
    (v_id, '書類審査不合格', 1,    'red',    30),
    (v_id, '一次面接',       2,    'purple', 40),
    (v_id, '二次面接',       2,    'purple', 50),
    (v_id, '面接不合格',     2,    'red',    60),
    (v_id, '最終面接',       3,    'orange', 70),
    (v_id, '最終面接不合格', 3,    'red',    80),
    (v_id, '内定',           4,    'green',  90),
    (v_id, '内定承諾',       4,    'green',  100),
    (v_id, '内定辞退',       4,    'gray',   110),
    (v_id, '選考辞退',       null, 'gray',   120);

  return v_id;
end;
$$;

revoke execute on function public.create_workspace(text, date, text) from public, anon;
grant execute on function public.create_workspace(text, date, text) to authenticated;
