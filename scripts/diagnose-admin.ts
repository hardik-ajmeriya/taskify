/**
 * Why can the service-role client not read public tables?
 *
 * verify-stage3 shows writes landing but every admin read coming back empty
 * with a blank error message. This prints the full error object for each,
 * which the blank `.message` was hiding.
 */

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const admin = createClient(URL, SERVICE, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function show(label: string, r: { data: unknown; error: unknown; count?: number | null }) {
  console.log(`\n${label}`);
  console.log(`  count : ${r.count ?? '(not requested)'}`);
  console.log(`  rows  : ${Array.isArray(r.data) ? r.data.length : r.data === null ? 'null' : 1}`);
  console.log(`  error : ${r.error ? JSON.stringify(r.error) : 'none'}`);
}

async function main() {
  console.log('\nService-role diagnostic');
  console.log(`  project: ${URL}`);

  // 1. Does the key work at all? auth.users is outside public and was never
  //    touched by the RLS migration.
  const users = await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
  console.log(`\nauth.admin.listUsers`);
  console.log(`  error : ${users.error ? JSON.stringify(users.error) : 'none'}`);
  console.log(`  users : ${users.data?.users?.length ?? 0}`);

  // 2. A plain read on a forced table.
  show('public.tasks — select id limit 1', await admin.from('tasks').select('id').limit(1));

  // 3. The exact shape verify-stage3 uses.
  show(
    'public.sync_log — head count',
    await admin.from('sync_log').select('id', { count: 'exact', head: true }),
  );

  // 4. Same table, without head, to separate "cannot read" from "head+count".
  show('public.sync_log — select id limit 1', await admin.from('sync_log').select('id').limit(1));

  // 5. profiles, to confirm it is every table and not one of them.
  show('public.profiles — select id limit 1', await admin.from('profiles').select('id').limit(1));

  console.log('\nReading this:');
  console.log('  listUsers works + every public read empty  -> a table-level problem (FORCE RLS or grants)');
  console.log('  head count fails but plain select works    -> the verifier is wrong, not the schema');
  console.log('  everything fails                           -> the key or the URL\n');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
