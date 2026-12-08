-- 行程新增、修改、刪除時，更新連結的應募的 updated_at（phase_1.md 第 3 節「更新日」）。
-- authenticated 沒有 applications.updated_at 的 update 權限，所以用 security definer；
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

revoke execute on function public.touch_event_application() from public, anon, authenticated;

create trigger events_touch_application
  after insert or update or delete on public.events
  for each row execute function public.touch_event_application();
