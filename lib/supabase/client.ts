'use client';

import { createBrowserClient } from '@supabase/ssr';

/**
 * Browser client. Session lives in httpOnly cookies written by @supabase/ssr,
 * never in localStorage, so an XSS cannot walk off with a session.
 *
 * This client reads. It does NOT write product data: every write enters the
 * Dexie queue and reaches the server only through POST /api/sync.
 */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
