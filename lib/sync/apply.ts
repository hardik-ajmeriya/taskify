/**
 * The server half of sync. Kept out of route.ts so it imports nothing from
 * Next and can be exercised against a real Supabase project by a script.
 *
 * The contract, in one line: the device owns the user's intent, the server
 * owns the ordering.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DayPlan as DayPlanSchema,
  FocusSession as FocusSessionSchema,
  Project as ProjectSchema,
  SubStep as SubStepSchema,
  type SyncEntity,
  type SyncRequest,
  type SyncResponse,
  Task as TaskSchema,
} from '@/lib/schema';

/** Which table each entity lands in, and how its payload is validated. */
const ENTITIES = {
  task: { table: 'tasks', schema: TaskSchema, owned: true },
  project: { table: 'projects', schema: ProjectSchema, owned: true },
  day_plan: { table: 'day_plans', schema: DayPlanSchema, owned: true },
  focus_session: { table: 'focus_sessions', schema: FocusSessionSchema, owned: true },
  // sub_steps reach the user through their parent task, so they carry no
  // user_id of their own. RLS checks the parent with an exists subquery.
  sub_step: { table: 'sub_steps', schema: SubStepSchema, owned: false },
} as const satisfies Record<SyncEntity, { table: string; schema: unknown; owned: boolean }>;

export type ApplyResult = SyncResponse;

export async function applySync(
  supabase: SupabaseClient,
  userId: string,
  request: SyncRequest,
): Promise<ApplyResult> {
  const applied: string[] = [];
  const rejected: Array<{ id: string; reason: string }> = [];

  for (const mutation of request.mutations) {
    const spec = ENTITIES[mutation.entity];

    // 1. Idempotency. A service worker retry is not something you can prevent,
    //    so the same mutation id arriving twice must be a no-op, not a second
    //    write. The unique index on (user_id, mutation_id) is the guarantee;
    //    this lookup is what turns a duplicate into an `applied` instead of a
    //    constraint error.
    const { data: seen, error: seenError } = await supabase
      .from('sync_log')
      .select('id')
      .eq('user_id', userId)
      .eq('mutation_id', mutation.id)
      .maybeSingle();

    if (seenError) {
      rejected.push({ id: mutation.id, reason: `sync_log lookup failed: ${seenError.message}` });
      continue;
    }
    if (seen) {
      applied.push(mutation.id);
      continue;
    }

    // 2. Validate. The client imports this same schema, so a payload that
    //    fails here is a bug, not a user error — but it is still refused.
    const parsed = (spec.schema as { safeParse: (d: unknown) => { success: boolean; data?: unknown; error?: { issues: unknown[] } } })
      .safeParse(mutation.data);
    if (!parsed.success) {
      rejected.push({ id: mutation.id, reason: `invalid ${mutation.entity} payload` });
      continue;
    }
    const row = parsed.data as Record<string, unknown>;

    // 3. user_id comes from the SESSION. Whatever the payload claimed is
    //    dropped on the floor. This single line is the difference between an
    //    offline-first app and an IDOR.
    const payload: Record<string, unknown> = { ...row };
    delete payload.user_id;
    if (spec.owned) payload.user_id = userId;

    // rev and updated_at are server-owned; the triggers set them.
    delete payload.rev;
    delete payload.updated_at;

    if (mutation.op === 'delete') {
      // Soft delete everywhere. A hard delete cannot be replayed to a phone
      // that was offline when it happened.
      if (mutation.entity === 'focus_session') {
        rejected.push({ id: mutation.id, reason: 'focus sessions are append-only' });
        continue;
      }
      const { error } = await supabase
        .from(spec.table)
        .update({ deleted: true })
        .eq('id', row.id as string);
      if (error) {
        rejected.push({ id: mutation.id, reason: error.message });
        continue;
      }
    } else {
      const { error } = await supabase.from(spec.table).upsert(payload, { onConflict: 'id' });
      if (error) {
        // A foreign-key failure here is the common honest rejection: the
        // parent task was deleted on another device.
        rejected.push({
          id: mutation.id,
          reason: error.code === '23503' ? 'the parent record was deleted' : error.message,
        });
        continue;
      }
    }

    // The ledger is appended through a security definer function, so the
    // session never holds write rights on sync_log and user_id comes from
    // auth.uid() inside the database. The function is idempotent on
    // (user_id, mutation_id), which is what holds under two concurrent
    // retries of the same mutation.
    const { error: logError } = await supabase.rpc('log_sync_mutation', {
      p_entity: mutation.entity,
      p_entity_id: row.id as string,
      p_op: mutation.op,
      p_client_rev: mutation.rev,
      p_mutation_id: mutation.id,
    });

    if (logError) {
      rejected.push({ id: mutation.id, reason: `sync_log append failed: ${logError.message}` });
      continue;
    }

    applied.push(mutation.id);
  }

  // 4. Pull, in the same round trip. On a 4G reconnect that is one request.
  const changes = await pullChanges(supabase, userId, request.since);
  const serverRev = await currentServerRev(supabase, userId, request.since);

  return {
    serverRev,
    applied,
    rejected,
    changes,
    // Lets the client measure its own clock drift before merging on updated_at.
    serverTime: new Date().toISOString(),
  };
}

/** Everything that changed above `since`, newest state of each row. */
async function pullChanges(
  supabase: SupabaseClient,
  userId: string,
  since: number,
): Promise<SyncResponse['changes']> {
  const { data: log, error } = await supabase
    .from('sync_log')
    .select('entity, entity_id, op, server_rev')
    .eq('user_id', userId)
    .gt('server_rev', since)
    .order('server_rev', { ascending: true })
    .limit(1000);

  if (error || !log || log.length === 0) return [];

  // One row can appear several times in the log. Only its current state ships.
  const latest = new Map<string, { entity: SyncEntity; entity_id: string; op: 'upsert' | 'delete' }>();
  for (const entry of log) {
    latest.set(`${entry.entity}:${entry.entity_id}`, entry as never);
  }

  const byEntity = new Map<SyncEntity, string[]>();
  for (const entry of latest.values()) {
    if (!byEntity.has(entry.entity)) byEntity.set(entry.entity, []);
    byEntity.get(entry.entity)!.push(entry.entity_id);
  }

  const changes: SyncResponse['changes'] = [];
  for (const [entity, ids] of byEntity) {
    const spec = ENTITIES[entity];
    if (!spec) continue;
    const { data: rows } = await supabase.from(spec.table).select('*').in('id', ids);
    for (const dbRow of rows ?? []) {
      const { user_id: _ignored, ...rest } = dbRow as Record<string, unknown>;
      changes.push({
        entity,
        op: (rest as { deleted?: boolean }).deleted ? 'delete' : 'upsert',
        data: rest,
      });
    }
  }

  return changes;
}

/**
 * The head of this user's log. The device stores it as `since` and asks for
 * everything above it next time.
 */
async function currentServerRev(
  supabase: SupabaseClient,
  userId: string,
  fallback: number,
): Promise<number> {
  const { data } = await supabase
    .from('sync_log')
    .select('server_rev')
    .eq('user_id', userId)
    .order('server_rev', { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as { server_rev?: number } | null)?.server_rev ?? fallback;
}
