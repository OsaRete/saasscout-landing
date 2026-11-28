-- Protect the founder-side creation surface independently of public submission
-- quotas and provider spending. A single row per founder is reused each hour.
create table public.validation_owner_write_budget (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null,
  commands integer not null check (commands between 1 and 180)
);
alter table public.validation_owner_write_budget enable row level security;
revoke all on table public.validation_owner_write_budget from public, anon, authenticated, service_role;
grant select, insert, update on table public.validation_owner_write_budget to service_role;

create function public.validation_take_owner_write_slot(p_owner_id uuid)
returns boolean language plpgsql security invoker
set search_path = ''
as $$
declare
  bucket timestamptz := date_trunc('hour', statement_timestamp(), 'UTC');
begin
  insert into public.validation_owner_write_budget as budget (owner_id, window_started_at, commands)
  values (p_owner_id, bucket, 1)
  on conflict (owner_id) do update
    set window_started_at = excluded.window_started_at,
        commands = case when budget.window_started_at < excluded.window_started_at then 1 else budget.commands + 1 end
    where budget.window_started_at < excluded.window_started_at
      or (budget.window_started_at = excluded.window_started_at and budget.commands < 180);
  return found;
end;
$$;

revoke all on function public.validation_take_owner_write_slot(uuid) from public, anon, authenticated;
grant execute on function public.validation_take_owner_write_slot(uuid) to service_role;
