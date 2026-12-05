-- 個人設定與彙整信設定。帳號本身由 Supabase Auth 管理。
create table public.profiles (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  display_name   text not null default '' check (length(display_name) <= 50),
  notify_email   text not null,
  timezone       text not null default 'Asia/Tokyo',
  digest_enabled boolean not null default true,
  digest_time    time not null default '20:00',
  created_at     timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- 使用者只能讀、改自己的 profile；新增由 trigger 處理，刪除隨帳號 cascade。
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, notify_email, timezone, digest_enabled, digest_time)
  on public.profiles to authenticated;

-- auth.users 新增時自動建立 profile。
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
    left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
                  split_part(new.email, '@', 1)), 50),
    new.email
  );
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
