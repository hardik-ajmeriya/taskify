/**
 * POST /api/sync — the only write path in the whole app.
 *
 * A thin shell: authenticate, validate, hand off to applySync. Everything
 * worth testing lives in lib/sync/apply.ts, which imports nothing from Next.
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { applySync } from '@/lib/sync/apply';
import { SyncRequest } from '@/lib/schema';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  const supabase = await createClient();

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) {
    return NextResponse.json({ error: 'not authenticated' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'body is not JSON' }, { status: 400 });
  }

  const parsed = SyncRequest.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'invalid sync request', issues: parsed.error.issues },
      { status: 400 },
    );
  }

  // The user id comes from the session. The payload's is never read.
  const result = await applySync(supabase, auth.user.id, parsed.data);

  return NextResponse.json(result, {
    // A sync response is never cacheable; caching a write is a correctness bug.
    headers: { 'cache-control': 'no-store' },
  });
}
