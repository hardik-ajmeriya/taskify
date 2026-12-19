import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/**
 * A route rather than a Server Action so the sign-out form works with no
 * JavaScript, and so the redirect carries the cleared cookies.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL('/login', new URL(request.url).origin), { status: 303 });
}
