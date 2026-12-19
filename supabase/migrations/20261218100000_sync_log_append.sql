-- Taskify — 0005 let a session append to its own sync log, without giving it
-- the table.
--
-- Caught by scripts/verify-stage3.ts: "permission denied for table sync_log".
-- Migration 0002 grants authenticated SELECT only, by design, but /api/sync
-- runs as the user's own session and has to write the ledger.
--
-- Granting INSERT would hand the client the ledger. The ledger decides what
-- counts as already-applied and what server_rev a device is told about, so a
-- client that can write it can forge a mutation_id and make a real pending
-- write look applied. Only to its own data — but it is not the client's to own.
--
-- So: a security definer function. authenticated gets EXECUTE and still no
-- table rights, and user_id is taken from auth.uid() inside the database
-- rather than from anything the caller passed.

create or replace function public.log_sync_mutation(
  p_entity      text,
  p_entity_id   uuid,
  p_op          sync_op,
  p_client_rev  int,
  p_mutation_id uuid
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_rev  bigint;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  -- ON CONFLICT makes idempotency atomic. The read-then-write in the route
  -- handler is an optimisation that saves a redundant upsert; this is the
  -- part that actually holds under two concurrent retries of one mutation.
  insert into sync_log (user_id, entity, entity_id, op, client_rev, mutation_id)
  values (v_user, p_entity, p_entity_id, p_op, p_client_rev, p_mutation_id)
  on conflict (user_id, mutation_id) do nothing
  returning server_rev into v_rev;

  -- Already logged by an earlier attempt: return the rev it got the first time,
  -- so the caller reports `applied` rather than inventing a new revision.
  if v_rev is null then
    select server_rev into v_rev
    from sync_log
    where user_id = v_user and mutation_id = p_mutation_id;
  end if;

  return v_rev;
end;
$$;

-- EXECUTE only. No insert, update or delete on the table itself.
revoke all on function public.log_sync_mutation(text, uuid, sync_op, int, uuid) from public;
grant execute on function public.log_sync_mutation(text, uuid, sync_op, int, uuid) to authenticated;
