-- 彙整信每 5 分鐘掃描一次，寄送時間只接受 5 分鐘單位（秒為 0）。
alter table public.profiles
  add constraint profiles_digest_time_check
  check (
    extract(second from digest_time) = 0
    and extract(minute from digest_time)::int % 5 = 0
  );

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

revoke execute on function public.profiles_validate_timezone() from public, anon, authenticated;

create trigger profiles_validate_timezone
  before insert or update of timezone on public.profiles
  for each row execute function public.profiles_validate_timezone();
