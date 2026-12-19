import { createClient } from '@supabase/supabase-js';

/**
 * Service-role client. Bypasses RLS, so it is used in exactly two places:
 * /api/cron/notify and /api/calendar/sync. Never in any path a logged-in user
 * can reach, and never imported into client code.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set');

  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
