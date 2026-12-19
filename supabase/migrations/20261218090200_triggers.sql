-- Taskify — 0003 triggers and functions
--
-- Two jobs:
--   1. Create the profiles row on first sign-in, so there is no "create
--      account" endpoint anyone can forget to call.
--   2. Stamp updated_at and bump rev on every update, so the sync merge never
--      depends on a client remembering to send them.

set search_path = public;

-- --------------------------------------------- profile on first sign-in ----
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, tz, locale)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'tz', ''), 'Asia/Kolkata'),
    coalesce(nullif(new.raw_user_meta_data ->> 'locale', ''), 'en-IN')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------ updated_at and rev -------
create or replace function public.touch_row()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.touch_row_rev()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  -- rev is server-owned. A client that sends its own rev is ignored here on
  -- purpose: the device owns intent, the server owns ordering.
  new.rev := old.rev + 1;
  return new;
end;
$$;

create trigger profiles_touch          before update on profiles
  for each row execute function public.touch_row();
create trigger focus_sessions_touch    before update on focus_sessions
  for each row execute function public.touch_row();
create trigger calendar_accounts_touch before update on calendar_accounts
  for each row execute function public.touch_row();
create trigger weekly_summaries_touch  before update on weekly_summaries
  for each row execute function public.touch_row();

create trigger projects_touch  before update on projects
  for each row execute function public.touch_row_rev();
create trigger day_plans_touch before update on day_plans
  for each row execute function public.touch_row_rev();
create trigger tasks_touch     before update on tasks
  for each row execute function public.touch_row_rev();
create trigger sub_steps_touch before update on sub_steps
  for each row execute function public.touch_row_rev();

-- ----------------------------------------------- done_at bookkeeping -------
-- Keeps the "done beats not-done" conflict rule honest: the moment a task
-- became done is a fact, not something a merge can invent.
create or replace function public.stamp_task_done_at()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'done' and (old.status is distinct from 'done') then
    new.done_at := coalesce(new.done_at, now());
  elsif new.status <> 'done' then
    new.done_at := null;
  end if;
  return new;
end;
$$;

create trigger tasks_done_at before update on tasks
  for each row execute function public.stamp_task_done_at();

-- -------------------------------------------- helper for the sync route ----
-- Returns the current head of the sync counter. The device stores this as
-- `since` and asks for everything above it on the next round trip.
create or replace function public.current_sync_rev()
returns bigint
language sql
stable
as $$ select coalesce(last_value, 0) from sync_rev_seq $$;

grant execute on function public.current_sync_rev() to authenticated;
