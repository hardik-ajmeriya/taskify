/**
 * Stage 3 gate: applySync against the real Supabase project, as two users.
 *
 *   npm run verify:stage3
 *
 * This is the half the fake-indexeddb tests cannot reach — idempotency, the
 * session-derived user_id, the pull cursor, and RLS under a real session.
 * Two throwaway users are created and deleted again.
 */

import 'dotenv/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { applySync } from '../lib/sync/apply';
import type { SyncRequest } from '../lib/schema';

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!URL || !ANON || !SERVICE) {
  console.error('Missing env. See .env.example.');
  process.exit(1);
}

const admin = createClient(URL, SERVICE, {
  auth: { autoRefreshToken: false, persistSession: false },
});

let passed = 0;
let failed = 0;
function check(label: string, ok: boolean, detail = '') {
  if (ok) {
    passed++;
    console.log(`  PASS  ${label}`);
  } else {
    failed++;
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

async function makeUser(tag: string) {
  const email = `stage3+${tag}-${Date.now()}@taskify.test`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { tz: 'Asia/Kolkata' },
  });
  if (error || !data.user) throw new Error(`createUser ${tag}: ${error?.message}`);

  const client = createClient(URL!, ANON!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw new Error(`signIn ${tag}: ${signInError.message}`);
  return { id: data.user.id, client };
}

function taskMutation(taskId: string, over: Record<string, unknown> = {}) {
  const nowIso = new Date().toISOString();
  return {
    id: randomUUID(),
    entity: 'task' as const,
    op: 'upsert' as const,
    rev: 1,
    at: nowIso,
    data: {
      id: taskId,
      project_id: null,
      title: 'Build checkout page',
      notes: null,
      day: nowIso.slice(0, 10),
      start_min: 660,
      length_min: 120,
      status: 'planned',
      order_key: 1000,
      done_at: null,
      updated_at: nowIso,
      rev: 1,
      deleted: false,
      ...over,
    },
  };
}

async function main() {
  console.log('\nTaskify — stage 3 verification');
  console.log(`  project: ${URL}\n`);

  const a = await makeUser('a');
  const b = await makeUser('b');
  const taskId = randomUUID();

  try {
    // ------------------------------------------------- 1. push and pull ---
    console.log('1. One round trip pushes and pulls');
    let serverRev = 0;
    {
      const req: SyncRequest = { since: 0, mutations: [taskMutation(taskId)] };
      const res = await applySync(a.client as SupabaseClient, a.id, req);
      check('the mutation is applied', res.applied.length === 1, JSON.stringify(res.rejected));
      check('nothing is rejected', res.rejected.length === 0);
      check('a serverRev comes back', res.serverRev > 0, String(res.serverRev));
      check('serverTime is present for skew measurement', !!Date.parse(res.serverTime));
      check('the pull carries the row back', res.changes.some((c) => (c.data as { id: string }).id === taskId));
      check('no user_id leaks to the client', res.changes.every((c) => !('user_id' in (c.data as object))));
      serverRev = res.serverRev;
    }

    // ----------------------------------------------- 2. idempotency -------
    console.log('\n2. A duplicate POST is harmless');
    {
      const mutation = taskMutation(randomUUID());
      const first = await applySync(a.client as SupabaseClient, a.id, { since: serverRev, mutations: [mutation] });
      const second = await applySync(a.client as SupabaseClient, a.id, { since: serverRev, mutations: [mutation] });
      check('both calls report it applied', first.applied.length === 1 && second.applied.length === 1);

      const { data: logRows, error: countError } = await admin
        .from('sync_log')
        .select('id')
        .eq('user_id', a.id)
        .eq('mutation_id', mutation.id);
      check(
        'sync_log holds exactly one row for that mutation id',
        logRows?.length === 1,
        countError ? `query failed: ${JSON.stringify(countError)}` : `${logRows?.length} rows`,
      );
    }

    // ------------------------------------- 3. user_id comes from session ---
    console.log("\n3. The payload's user_id is ignored");
    {
      const spoofed = taskMutation(randomUUID(), { user_id: b.id });
      const res = await applySync(a.client as SupabaseClient, a.id, { since: 0, mutations: [spoofed] });
      check('the mutation still applies', res.applied.length === 1, JSON.stringify(res.rejected));

      const { data: row } = await admin
        .from('tasks')
        .select('user_id')
        .eq('id', (spoofed.data as { id: string }).id)
        .single();
      check("the row belongs to A, not to the B it claimed", row?.user_id === a.id, row?.user_id);
    }

    // ------------------------------------------- 4. rev is server-owned ---
    console.log('\n4. A client-sent rev is ignored');
    {
      const update = taskMutation(taskId, { title: 'Renamed', rev: 999 });
      await applySync(a.client as SupabaseClient, a.id, { since: 0, mutations: [update] });
      const { data: row } = await admin.from('tasks').select('rev, title').eq('id', taskId).single();
      check('title updated', row?.title === 'Renamed');
      check('rev is the server count, not 999', row?.rev !== 999 && (row?.rev ?? 0) >= 2, String(row?.rev));
    }

    // ---------------------------------------------- 5. soft delete only ---
    console.log('\n5. A delete mutation is a soft delete');
    {
      const del = {
        id: randomUUID(),
        entity: 'task' as const,
        op: 'delete' as const,
        rev: 1,
        at: new Date().toISOString(),
        data: (taskMutation(taskId).data as Record<string, unknown>),
      };
      const res = await applySync(a.client as SupabaseClient, a.id, { since: 0, mutations: [del] });
      check('the delete applies', res.applied.length === 1, JSON.stringify(res.rejected));
      const { data: row } = await admin.from('tasks').select('deleted').eq('id', taskId).single();
      check('the row survives with deleted = true', row?.deleted === true);
    }

    // -------------------------------------- 6. focus sessions append only --
    console.log('\n6. focus_sessions cannot be deleted');
    {
      const del = {
        id: randomUUID(),
        entity: 'focus_session' as const,
        op: 'delete' as const,
        rev: 1,
        at: new Date().toISOString(),
        data: {
          id: randomUUID(),
          task_id: taskId,
          started_at: new Date().toISOString(),
          ended_at: null,
          paused_ms: 0,
          source: 'now_card',
          updated_at: new Date().toISOString(),
        },
      };
      const res = await applySync(a.client as SupabaseClient, a.id, { since: 0, mutations: [del] });
      check('it is rejected, not silently dropped', res.rejected.length === 1);
      check('with a reason the client can show', /append-only/.test(res.rejected[0]?.reason ?? ''));
    }

    // --------------------------------------------- 7. the pull is scoped --
    console.log("\n7. B's pull never sees A's rows");
    {
      // Guard: this check passes trivially when nothing was ever written, which
      // is exactly how it reported green while the ledger was unwritable.
      const { data: aRows, error: aErr } = await admin
        .from('sync_log')
        .select('id')
        .eq('user_id', a.id);
      check(
        'A has rows for B to fail to see',
        (aRows?.length ?? 0) > 0,
        aErr ? `query failed: ${JSON.stringify(aErr)}` : `A has ${aRows?.length} log rows`,
      );

      const res = await applySync(b.client as SupabaseClient, b.id, { since: 0, mutations: [] });
      check('B pulls nothing of A', res.changes.length === 0, `${res.changes.length} rows`);
      check('and B has its own serverRev', res.serverRev === 0, String(res.serverRev));
    }

    // ------------------------------------------- 8. the cursor advances ---
    console.log('\n8. `since` stops the same row coming back forever');
    {
      const head = await applySync(a.client as SupabaseClient, a.id, { since: 0, mutations: [] });
      const atHead = await applySync(a.client as SupabaseClient, a.id, {
        since: head.serverRev,
        mutations: [],
      });
      check('a pull at the head returns no changes', atHead.changes.length === 0, `${atHead.changes.length} rows`);
    }
  } finally {
    await admin.auth.admin.deleteUser(a.id);
    await admin.auth.admin.deleteUser(b.id);
    console.log('\n9. Cleanup');
    const { data: left, error: countError } = await admin
      .from('sync_log')
      .select('id')
      .eq('user_id', a.id);
    check(
      'the sync log cascaded away with the user',
      left?.length === 0,
      countError ? `query failed: ${JSON.stringify(countError)}` : `${left?.length} rows left`,
    );
  }

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('\nverification crashed:', e);
  process.exit(1);
});
