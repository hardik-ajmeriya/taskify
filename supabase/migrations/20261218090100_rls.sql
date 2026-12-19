-- Taskify — 0002 row level security
--
-- The whole of the authorisation model is `auth.uid() = user_id`, enforced by
-- Postgres rather than remembered in each handler. Child tables (sub_steps,
-- calendar_events) reach the user through their parent with an exists subquery.
--
-- Two rules that are easy to get wrong and expensive to fix:
--   1. FORCE row level security, so a table owner cannot bypass it either.
--   2. Revoke everything from anon. An anon key in a phone's JS bundle is
--      public; RLS is the only thing between it and the data.

-- -------------------------------------------------------- grants first ----
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

alter default privileges in schema public revoke all on tables from anon, authenticated;

-- authenticated gets table-level rights; RLS then narrows them to own rows.
grant select, insert, update, delete on
  profiles, projects, day_plans, tasks, sub_steps, focus_sessions,
  calendar_accounts, push_subscriptions
  to authenticated;

-- Read-only to the client: written by the server with the service role.
grant select on calendar_events, weekly_summaries, sync_log to authenticated;

-- notification_log is service-role only. authenticated gets nothing at all.

-- -------------------------------------------------------- enable + force --
alter table profiles           enable row level security;
alter table projects           enable row level security;
alter table day_plans          enable row level security;
alter table tasks              enable row level security;
alter table sub_steps          enable row level security;
alter table focus_sessions     enable row level security;
alter table calendar_accounts  enable row level security;
alter table calendar_events    enable row level security;
alter table push_subscriptions enable row level security;
alter table notification_log   enable row level security;
alter table weekly_summaries   enable row level security;
alter table sync_log           enable row level security;

alter table profiles           force row level security;
alter table projects           force row level security;
alter table day_plans          force row level security;
alter table tasks              force row level security;
alter table sub_steps          force row level security;
alter table focus_sessions     force row level security;
alter table calendar_accounts  force row level security;
alter table calendar_events    force row level security;
alter table push_subscriptions force row level security;
alter table notification_log   force row level security;
alter table weekly_summaries   force row level security;
alter table sync_log           force row level security;

-- ------------------------------------------------------------- profiles ---
create policy profiles_select on profiles
  for select to authenticated using (auth.uid() = id);
create policy profiles_update on profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
-- No insert policy: the row is created by the on_auth_user_created trigger.
-- No delete policy: account deletion removes auth.users and cascades.

-- ------------------------------------------- owned tables, one shape each --
-- `with check` on insert AND update is what stops a client moving a row to
-- another user_id. `using` alone would allow exactly that.

create policy projects_select on projects
  for select to authenticated using (auth.uid() = user_id);
create policy projects_insert on projects
  for insert to authenticated with check (auth.uid() = user_id);
create policy projects_update on projects
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy projects_delete on projects
  for delete to authenticated using (auth.uid() = user_id);

create policy day_plans_select on day_plans
  for select to authenticated using (auth.uid() = user_id);
create policy day_plans_insert on day_plans
  for insert to authenticated with check (auth.uid() = user_id);
create policy day_plans_update on day_plans
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy day_plans_delete on day_plans
  for delete to authenticated using (auth.uid() = user_id);

create policy tasks_select on tasks
  for select to authenticated using (auth.uid() = user_id);
create policy tasks_insert on tasks
  for insert to authenticated with check (auth.uid() = user_id);
create policy tasks_update on tasks
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy tasks_delete on tasks
  for delete to authenticated using (auth.uid() = user_id);

create policy focus_sessions_select on focus_sessions
  for select to authenticated using (auth.uid() = user_id);
create policy focus_sessions_insert on focus_sessions
  for insert to authenticated with check (auth.uid() = user_id);
create policy focus_sessions_update on focus_sessions
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- No delete policy: append-only.

create policy calendar_accounts_select on calendar_accounts
  for select to authenticated using (auth.uid() = user_id);
create policy calendar_accounts_insert on calendar_accounts
  for insert to authenticated with check (auth.uid() = user_id);
create policy calendar_accounts_update on calendar_accounts
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy calendar_accounts_delete on calendar_accounts
  for delete to authenticated using (auth.uid() = user_id);

create policy push_subscriptions_select on push_subscriptions
  for select to authenticated using (auth.uid() = user_id);
create policy push_subscriptions_insert on push_subscriptions
  for insert to authenticated with check (auth.uid() = user_id);
create policy push_subscriptions_update on push_subscriptions
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy push_subscriptions_delete on push_subscriptions
  for delete to authenticated using (auth.uid() = user_id);

-- ----------------------------------------- child tables, via their parent --
create policy sub_steps_select on sub_steps
  for select to authenticated using (
    exists (select 1 from tasks t where t.id = sub_steps.task_id and t.user_id = auth.uid())
  );
create policy sub_steps_insert on sub_steps
  for insert to authenticated with check (
    exists (select 1 from tasks t where t.id = sub_steps.task_id and t.user_id = auth.uid())
  );
create policy sub_steps_update on sub_steps
  for update to authenticated using (
    exists (select 1 from tasks t where t.id = sub_steps.task_id and t.user_id = auth.uid())
  ) with check (
    exists (select 1 from tasks t where t.id = sub_steps.task_id and t.user_id = auth.uid())
  );
create policy sub_steps_delete on sub_steps
  for delete to authenticated using (
    exists (select 1 from tasks t where t.id = sub_steps.task_id and t.user_id = auth.uid())
  );

create policy calendar_events_select on calendar_events
  for select to authenticated using (
    exists (
      select 1 from calendar_accounts a
      where a.id = calendar_events.calendar_account_id and a.user_id = auth.uid()
    )
  );
-- No write policies: /api/calendar/sync writes these with the service role.

-- ------------------------------------------------- server-written, own-read
create policy weekly_summaries_select on weekly_summaries
  for select to authenticated using (auth.uid() = user_id);

create policy sync_log_select on sync_log
  for select to authenticated using (auth.uid() = user_id);

-- notification_log: no policies at all. With RLS enabled and no policy, every
-- authenticated read and write is denied; only the service role sees it.
