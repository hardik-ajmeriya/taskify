import 'server-only';
import { createClient } from '@supabase/supabase-js';

/**
 * Service-role client. Bypasses RLS, so it is used in exactly two places:
 * /api/cron/notify and /api/calendar/sync. Never in any path a logged-in user
 * can reach, and never imported into client code.
 *
 * `server-only` makes that last sentence enforced rather than hoped for: an
 * import from a client component fails the BUILD. Nothing imports this file
 * today, which is exactly when the guard is cheapest to add — the key it
 * reads bypasses every row-level policy in the database.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set');

  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
