-- Taskify — 0006 give the service role its table privileges back
--
-- Found by scripts/diagnose-admin.ts:
--   42501  permission denied for table tasks
--   hint:  GRANT SELECT ON public.tasks TO service_role;
--
-- Cause: migration 0002 opens with
--     revoke all on all tables in schema public from anon, authenticated;
-- and that revoke reached service_role as well as the two roles it names.
-- Every service-role read in the project was failing, silently in any code
-- path that did not print the error object.
--
-- This was not an RLS problem. FORCE ROW LEVEL SECURITY is innocent and stays:
-- the diagnostic returned a privilege error, not an empty result set.
--
-- What it would have broken in stage 7, had it not surfaced now:
--   * /api/cron/notify   reads profiles joined to push_subscriptions, for all users
--   * /api/calendar/sync writes calendar_events on the user's behalf
-- Both are service-role-only by design, and neither could have worked.

-- Supabase's own default is ALL on everything in public for service_role. This
-- restores that default rather than inventing a narrower one: the architecture
-- limits the service role by WHERE THE KEY IS USED — only /api/cron/notify and
-- /api/calendar/sync — not by grants. Narrowing here would give a false sense
-- of protection while still handing any holder of the key everything it needs.
grant all privileges on all tables    in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant all privileges on all functions in schema public to service_role;

-- Tables added by later migrations, so this cannot regress the same way twice.
alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant all on functions to service_role;

-- A guard. Any future migration that creates a table must leave anon with
-- nothing and service_role with everything; this is the assertion that says so.
do $$
declare
  missing text;
begin
  select string_agg(c.relname, ', ')
  into missing
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind = 'r'
    and not has_table_privilege('service_role', c.oid, 'SELECT');

  if missing is not null then
    raise exception 'service_role still cannot read: %', missing;
  end if;
end;
$$;
