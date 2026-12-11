-- 行程（面試與エージェント面談）。應募選填；時間以 UTC 存（timestamptz）。
-- 商業規則（時區轉換、進捗建議）在 server 端（src/lib/events/）；
-- 這裡只放資料一致性的保護：外鍵、check、RLS、updated_at。

-- 給複合外鍵用：行程連結的應募必須是同一個 workspace 的。
alter table public.applications
  add constraint applications_workspace_id_id_key unique (workspace_id, id);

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
    references public.applications (workspace_id, id) on delete cascade
);

create index events_workspace_starts_idx on public.events (workspace_id, starts_at);

create trigger events_set_updated_at
  before update on public.events
  for each row execute function public.set_updated_at();

-- RLS：寫入只限未封存的 workspace
alter table public.events enable row level security;

create policy events_select on public.events
  for select to authenticated
  using (public.is_workspace_owner(workspace_id));

create policy events_insert on public.events
  for insert to authenticated
  with check (public.is_workspace_writable(workspace_id));

create policy events_update on public.events
  for update to authenticated
  using (public.is_workspace_writable(workspace_id))
  with check (public.is_workspace_writable(workspace_id));

create policy events_delete on public.events
  for delete to authenticated
  using (public.is_workspace_writable(workspace_id));

revoke all on public.events from anon, authenticated;
grant select, insert, delete on public.events to authenticated;
grant update (
  kind, application_id, counterpart, starts_at, ends_at, format, location, note
) on public.events to authenticated;
