'use server';

import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { siteUrl } from '@/lib/site-url';

/**
 * Four doors: password, Google, magic link, and recovery.
 *
 * Password was added after the fact, so the rules it brought with it are
 * written down rather than assumed:
 *   - Minimum length is enforced HERE as well as in Supabase. The dashboard
 *     setting can be changed by anyone with access; this cannot.
 *   - Sign-in failures are never specific. "No account with that email" is a
 *     free account-enumeration oracle.
 *   - Changing a password signs out every OTHER session. If the reset happened
 *     because someone else had the old one, leaving their session alive makes
 *     the reset theatre.
 */

export type SignInResult = { ok: true; email: string } | { ok: false; message: string };
export type AuthResult = { ok: true } | { ok: false; message: string };

const PASSWORD_MIN = 8;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function readCredentials(formData: FormData):
  | { ok: true; email: string; password: string }
  | { ok: false; message: string } {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');

  if (!EMAIL_RE.test(email)) return { ok: false, message: 'That does not look like an email address.' };
  if (password.length < PASSWORD_MIN) {
    return { ok: false, message: `Password needs at least ${PASSWORD_MIN} characters.` };
  }
  return { ok: true, email, password };
}

/**
 * The timezone must come from the BROWSER.
 *
 * `Intl.DateTimeFormat().resolvedOptions().timeZone` inside a Server Action
 * resolves on the server — UTC on Vercel — so every account created in
 * production was starting in the wrong zone, and with it every day boundary.
 */
function readTz(formData: FormData): string {
  const tz = String(formData.get('tz') ?? '').trim();
  return /^[A-Za-z_]+\/[A-Za-z_+\-0-9/]+$/.test(tz) ? tz : 'Asia/Kolkata';
}

/**
 * Magic link.
 *
 * `emailRedirectTo` is only a fallback here: the email template is configured
 * to send token_hash to /api/auth/callback, so the link verifies server-side
 * and works on a device that never saw this request. See STAGE-5.md.
 */
export async function sendMagicLink(formData: FormData): Promise<SignInResult> {
  const email = String(formData.get('email') ?? '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return { ok: false, message: 'That does not look like an email address.' };
  }

  const supabase = await createClient();
  const origin = siteUrl((await headers()).get('origin'));

  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: `${origin}/api/auth/callback`,
      // The Postgres trigger on auth.users reads these when it creates the
      // profiles row, so a new account starts in the right timezone.
      data: { tz: readTz(formData), locale: 'en-IN' },
    },
  });

  if (error) return { ok: false, message: error.message };
  return { ok: true, email };
}

/**
 * Google, with SIGN-IN SCOPES ONLY — openid email profile. No calendar scope
 * here: someone who later declines the calendar still ends up with a working
 * account, and a new user does not meet one alarming consent screen as the
 * very first thing they see.
 */
export async function signInWithGoogle(): Promise<void> {
  const supabase = await createClient();
  const origin = siteUrl((await headers()).get('origin'));

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${origin}/api/auth/callback`,
      scopes: 'openid email profile',
    },
  });

  if (error || !data.url) {
    redirect(`/login?error=${encodeURIComponent(error?.message ?? 'Google sign-in is unavailable')}`);
  }
  redirect(data.url);
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

/** The signed-in user's id and email, or null. Read once in the app layout. */
export async function getSession(): Promise<{ id: string; email: string | null } | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  return { id: data.user.id, email: data.user.email ?? null };
}

// ------------------------------------------------------------- password ---

/**
 * Sign in.
 *
 * The error message is deliberately the same whether the email is unknown or
 * the password is wrong. Supabase already returns a generic
 * "Invalid login credentials" for both; this restates it in our own words
 * rather than passing provider strings to the user.
 */
export async function signInWithPassword(formData: FormData): Promise<AuthResult> {
  const parsed = readCredentials(formData);
  if (!parsed.ok) return parsed;

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.email,
    password: parsed.password,
  });

  if (error) {
    return { ok: false, message: 'That email and password do not match an account.' };
  }
  return { ok: true };
}

export type SignUpResult =
  | { ok: true; needsConfirmation: false }
  | { ok: true; needsConfirmation: true; email: string }
  | { ok: false; message: string };

/**
 * Create an account.
 *
 * Whether a session comes back depends on the project's "Confirm email"
 * setting, so both outcomes are handled rather than assumed. With confirmation
 * on, Supabase returns a user with an empty identities array for an address
 * that ALREADY exists — it does not error, precisely so the response cannot be
 * used to enumerate accounts. We keep that property: the screen says "check
 * your email" either way.
 */
export async function signUpWithPassword(formData: FormData): Promise<SignUpResult> {
  const parsed = readCredentials(formData);
  if (!parsed.ok) return parsed;

  const supabase = await createClient();
  const origin = siteUrl((await headers()).get('origin'));

  const { data, error } = await supabase.auth.signUp({
    email: parsed.email,
    password: parsed.password,
    options: {
      emailRedirectTo: `${origin}/api/auth/callback`,
      // Read by the handle_new_user trigger when it writes the profiles row.
      data: { tz: readTz(formData), locale: 'en-IN' },
    },
  });

  if (error) return { ok: false, message: error.message };
  if (data.session) return { ok: true, needsConfirmation: false };
  return { ok: true, needsConfirmation: true, email: parsed.email };
}

/**
 * Ask for a reset link.
 *
 * Always reports success. Telling someone "no account with that email" here is
 * the same oracle the sign-in message avoids, and this one is unauthenticated.
 *
 * The recovery email template must send token_hash, for the same reason the
 * magic link does — people ask for a reset on a laptop and open it on a phone,
 * and PKCE cannot cross devices. See STAGE-8.md.
 */
export async function requestPasswordReset(formData: FormData): Promise<SignInResult> {
  const email = String(formData.get('email') ?? '').trim();
  if (!EMAIL_RE.test(email)) {
    return { ok: false, message: 'That does not look like an email address.' };
  }

  const supabase = await createClient();
  const origin = siteUrl((await headers()).get('origin'));

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/api/auth/callback?next=/reset`,
  });

  /**
   * Rate limiting is the ONE failure worth showing.
   *
   * Everything else is swallowed on purpose, because an unauthenticated
   * endpoint that distinguishes outcomes tells anyone who asks which
   * addresses have accounts. A rate limit leaks nothing: it is counted per
   * sender and per address requested, whether or not an account exists, so
   * saying so cannot be used to probe.
   *
   * Swallowing it was actively harmful — the screen said "check your email"
   * while the provider had refused to send anything, which looks like a
   * broken app rather than a quota.
   */
  if (error !== null) {
    const limited = rateLimitMessage(error);
    if (limited !== null) return { ok: false, message: limited };
  }

  return { ok: true, email };
}

/**
 * Supabase has TWO email limits and they need different advice:
 *
 *   per-address cooldown — "For security purposes, you can only request this
 *       after 44 seconds". Short. Waiting genuinely fixes it.
 *   project hourly cap — the built-in SMTP allows only a handful an hour and
 *       is not meant for production. Waiting a minute does nothing, and
 *       telling someone to try again shortly is just a lie with a timer on it.
 *
 * Returns null when the error is not a rate limit, so every other failure
 * stays swallowed — see the enumeration note above.
 */
function rateLimitMessage(error: { status?: number; code?: string; message: string }): string | null {
  const seconds = /after (\d+) seconds?/i.exec(error.message)?.[1];
  if (seconds !== undefined) {
    return `Another link can be sent in ${seconds} seconds.`;
  }
  if (
    error.status === 429 ||
    error.code === 'over_email_send_rate_limit' ||
    /rate limit|too many requests/i.test(error.message)
  ) {
    return 'The email limit for this project has been reached. Try again in an hour, or set up SMTP in Supabase.';
  }
  return null;
}

/**
 * Set a new password. Requires the session that verifyOtp(type: 'recovery')
 * established, so this cannot be called by someone who only guessed an email.
 */
export async function updatePassword(formData: FormData): Promise<AuthResult> {
  const password = String(formData.get('password') ?? '');
  const confirm = String(formData.get('confirm') ?? '');

  if (password.length < PASSWORD_MIN) {
    return { ok: false, message: `Password needs at least ${PASSWORD_MIN} characters.` };
  }
  if (password !== confirm) return { ok: false, message: 'Those two passwords do not match.' };

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return { ok: false, message: 'That reset link has expired. Ask for a new one.' };
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { ok: false, message: error.message };

  // Everywhere else is logged out. A reset prompted by someone else knowing
  // the old password is pointless if their session survives it.
  await supabase.auth.signOut({ scope: 'others' });
  return { ok: true };
}
