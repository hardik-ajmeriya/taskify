/**
 * Stage 1 gate: one working authenticated end-to-end query, plus proof that
 * RLS actually isolates users. Run this before a single line of UI is written.
 *
 *   npm run verify:stage1
 *
 * It creates two throwaway users, exercises the real anon-key path as each of
 * them, and deletes both at the end. Nothing is left behind.
 *
 * Why passwords, when the product has none: this needs a session without a
 * mail round trip. The password provider stays on until stage 7, then goes off.
 */

import 'dotenv/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!URL || !ANON || !SERVICE) {
  console.error('Missing env. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

// The dashboard shows the REST endpoint right next to the Project URL and they
// are easy to confuse. supabase-js appends its own path, so a URL carrying
// /rest/v1 produces "Invalid path specified in request URL" from somewhere
// unhelpful. Fail here instead, with the fix in the message.
if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/.test(URL)) {
  console.error(
    `NEXT_PUBLIC_SUPABASE_URL is wrong: ${URL}\n` +
      'It must be the bare project URL, with no path and no trailing slash:\n' +
      '  https://<project-ref>.supabase.co\n' +
      'Not the REST endpoint (.../rest/v1/) and not the connection string.',
  );
  process.exit(1);
}

if (ANON === SERVICE) {
  console.error('The anon key and the service_role key are the same value. Re-copy them.');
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

function anonClient(): SupabaseClient {
  return createClient(URL!, ANON!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function makeUser(tag: string) {
  const email = `stage1+${tag}-${Date.now()}@taskify.test`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { tz: 'Asia/Kolkata', locale: 'en-IN' },
  });
  if (error || !data.user) throw new Error(`createUser ${tag}: ${error?.message}`);

  const client = anonClient();
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw new Error(`signIn ${tag}: ${signInError.message}`);

  return { id: data.user.id, email, client };
}

async function main() {
  console.log('\nTaskify — stage 1 verification');
  console.log(`  project: ${URL}\n`);

  const a = await makeUser('a');
  const b = await makeUser('b');
  const today = new Date().toISOString().slice(0, 10);

  try {
    // ---------------------------------------------- 1. profile trigger ----
    console.log('1. Profile row created by trigger, not by an endpoint');
    {
      const { data, error } = await a.client
        .from('profiles')
        .select('id, tz, theme, work_start_min, work_end_min, plan_at_min')
        .eq('id', a.id)
        .single();
      check('profiles row exists for the new user', !error && data?.id === a.id, error?.message);
      check('tz came from user_metadata', data?.tz === 'Asia/Kolkata', data?.tz);
      check('work window defaults to 09:00-18:00',
        data?.work_start_min === 540 && data?.work_end_min === 1080);
      check('plan reminder defaults to 09:00', data?.plan_at_min === 540);
    }

    // ------------------------------- 2. authenticated write and read back --
    console.log('\n2. Authenticated end-to-end write and read, through the anon key');
    let taskId = '';
    let projectId = '';
    {
      const { data: project, error: pErr } = await a.client
        .from('projects')
        .insert({ user_id: a.id, name: 'Varakh site' })
        .select()
        .single();
      check('insert project as its owner', !pErr && !!project, pErr?.message);
      projectId = project?.id ?? '';

      const { data: task, error: tErr } = await a.client
        .from('tasks')
        .insert({
          user_id: a.id,
          project_id: projectId,
          title: 'Build checkout page',
          day: today,
          start_min: 660,   // 11:00
          length_min: 120,  // 2h
          status: 'planned',
          order_key: 1000,
        })
        .select()
        .single();
      check('insert a planned task with minutes-from-midnight', !tErr && !!task, tErr?.message);
      check('start_min stored as 660, not a timestamp', task?.start_min === 660);
      check('rev starts at 1', task?.rev === 1);
      check('deleted defaults to false', task?.deleted === false);
      taskId = task?.id ?? '';

      const { data: readBack, error: rErr } = await a.client
        .from('tasks')
        .select('id, title, start_min, length_min, projects ( name )')
        .eq('day', today)
        .eq('deleted', false)
        .order('start_min');
      check('read the day back with its project joined',
        !rErr && readBack?.length === 1 && (readBack[0] as any)?.projects?.name === 'Varakh site',
        rErr?.message);
    }

    // -------------------------------------------- 3. server-owned fields ---
    console.log('\n3. rev and done_at are owned by the server');
    {
      const { data, error } = await a.client
        .from('tasks')
        .update({ status: 'done', rev: 999 })
        .eq('id', taskId)
        .select('rev, status, done_at')
        .single();
      check('update succeeds', !error, error?.message);
      check('rev bumped to 2, the client-sent 999 ignored', data?.rev === 2, String(data?.rev));
      check('done_at stamped when status became done', !!data?.done_at);
    }

    // ------------------------------------------------- 4. the constraints --
    console.log('\n4. Schema constraints hold without any handler code');
    {
      const { error: e1 } = await a.client
        .from('tasks')
        .insert({ user_id: a.id, title: 'No day but a time', start_min: 600, length_min: 30 });
      check('a start_min with no day is rejected', !!e1);

      const { error: e2 } = await a.client
        .from('tasks')
        .insert({ user_id: a.id, title: 'Inbox with a day', day: today, status: 'inbox' });
      check('status inbox with a day is rejected', !!e2);

      const { error: e3 } = await a.client
        .from('tasks')
        .insert({ user_id: a.id, title: 'Past midnight', day: today, start_min: 1400, length_min: 120, status: 'planned' });
      check('a task that runs past midnight is rejected', !!e3);

      const { error: e4 } = await a.client
        .from('day_plans')
        .insert([{ user_id: a.id, day: today }, { user_id: a.id, day: today }]);
      check('two day_plans for one day are rejected', !!e4);
    }

    // --------------------------------------------------- 5. RLS isolation --
    console.log('\n5. RLS — user B cannot touch user A');
    {
      const { data: cross, error } = await b.client.from('tasks').select('id').eq('id', taskId);
      check("B's select for A's task returns nothing", !error && cross?.length === 0, error?.message);

      const { data: upd } = await b.client
        .from('tasks').update({ title: 'hijacked' }).eq('id', taskId).select('id');
      check("B's update of A's task affects no rows", (upd?.length ?? 0) === 0);

      const { data: del } = await b.client
        .from('tasks').delete().eq('id', taskId).select('id');
      check("B's delete of A's task affects no rows", (del?.length ?? 0) === 0);

      const { error: spoof } = await b.client
        .from('tasks')
        .insert({ user_id: a.id, title: 'Written into A', day: today, start_min: 540, length_min: 30, status: 'planned' });
      check("B cannot insert a row carrying A's user_id", !!spoof, spoof?.message);

      const { error: move } = await b.client
        .from('projects').insert({ user_id: a.id, name: 'Into A' });
      check("B cannot create a project under A's user_id", !!move);
    }

    // ------------------------------------- 6. tables the client may not see
    console.log('\n6. Service-role-only tables are closed to authenticated users');
    {
      const { data: logRead, error: logErr } = await a.client
        .from('notification_log').select('id');
      check('notification_log select returns nothing or an error',
        !!logErr || (logRead?.length ?? 0) === 0);

      const { error: logWrite } = await a.client
        .from('notification_log').insert({ user_id: a.id, kind: 'plan', sent_on: today });
      check('notification_log insert is refused', !!logWrite);

      const { error: eventWrite } = await a.client
        .from('calendar_events')
        .insert({ calendar_account_id: randomUUID(), google_event_id: 'x', starts_at: new Date().toISOString(), ends_at: new Date().toISOString() });
      check('calendar_events insert is refused (Google always wins)', !!eventWrite);
    }

    // ------------------------------------------------- 7. the anon path ----
    console.log('\n7. A signed-out client sees nothing at all');
    {
      const stranger = anonClient();
      const { data, error } = await stranger.from('tasks').select('id');
      check('anon select on tasks returns nothing or an error',
        !!error || (data?.length ?? 0) === 0);
      const { error: insErr } = await stranger
        .from('tasks').insert({ user_id: a.id, title: 'anon', day: today, start_min: 540, length_min: 30, status: 'planned' });
      check('anon insert is refused', !!insErr);
    }

    // ------------------------------------------------- 8. soft delete ------
    console.log('\n8. Soft delete only');
    {
      await a.client.from('tasks').update({ deleted: true }).eq('id', taskId);
      const { data: visible } = await a.client
        .from('tasks').select('id').eq('deleted', false).eq('day', today);
      check('a soft-deleted task drops out of the day', (visible?.length ?? 0) === 0);
      const { data: still } = await a.client.from('tasks').select('id').eq('id', taskId);
      check('the row itself survives, so it can be replayed and exported',
        (still?.length ?? 0) === 1);
    }
  } finally {
    await admin.auth.admin.deleteUser(a.id);
    await admin.auth.admin.deleteUser(b.id);
    const { data: orphan } = await admin.from('profiles').select('id').eq('id', a.id);
    check('\n9. Deleting the auth user cascades the profile away',
      (orphan?.length ?? 0) === 0);
  }

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('\nverification crashed:', e);
  process.exit(1);
});
