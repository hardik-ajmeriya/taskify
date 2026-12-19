import { NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

/**
 * Where every door lands. It handles TWO flows on purpose, because they have
 * different constraints:
 *
 *   token_hash + type  — email magic link.
 *       Verified server-side with verifyOtp. Nothing is stored on the device
 *       that asked for the link, so it opens on ANY device.
 *
 *   code               — OAuth (Google), PKCE.
 *       The verifier lives in a cookie on the browser that started the flow,
 *       which is fine: Google redirects back to that same browser.
 *
 * Magic links must not use PKCE. People request a link on a laptop and open it
 * on their phone, and PKCE cannot survive that — the verifier is on the other
 * device. "PKCE code verifier not found in storage" is that, exactly.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const next = safeNext(url.searchParams.get('next'));
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type') as EmailOtpType | null;
  const code = url.searchParams.get('code');

  // Supabase puts its own failures on the query string before we see them.
  const providerError =
    url.searchParams.get('error_description') ?? url.searchParams.get('error');
  if (providerError) {
    return fail(url.origin, providerError);
  }

  const supabase = await createClient();

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) return fail(url.origin, error.message);
    return NextResponse.redirect(new URL(next, url.origin));
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return fail(url.origin, error.message);
    return NextResponse.redirect(new URL(next, url.origin));
  }

  return fail(url.origin, 'That sign-in link is missing its token. Ask for a new one.');
}

/**
 * OPEN REDIRECT GUARD.
 *
 * `new URL('https://evil.example', origin)` ignores the origin entirely and
 * returns the absolute URL, so passing `next` straight through turned this
 * endpoint into an open redirect — and an open redirect ON THE PAGE THAT
 * ESTABLISHES A SESSION is as bad as they get: the token is in the URL the
 * victim is following.
 *
 * Protocol-relative `//evil.example` is the same hole with different syntax,
 * which is why one leading slash is not enough of a check.
 */
function safeNext(raw: string | null): string {
  if (raw === null) return '/';
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/';
  return raw;
}

function fail(origin: string, message: string) {
  return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(message)}`, origin));
}
