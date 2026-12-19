'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { m } from 'motion/react';
import {
  sendMagicLink,
  signInWithGoogle,
  signInWithPassword,
  signUpWithPassword,
} from '@/lib/actions/auth';
import { Illustration } from '@/components/shared/illustration';
import { AuthField, AuthSubmit, GoogleMark, Divider, browserTz } from '@/components/auth/auth-bits';
import { riseIn } from '@/lib/motion/presets';

type Mode = 'signin' | 'signup';

/**
 * One screen, three doors, one hierarchy.
 *
 * Password is primary because it is the only one that works with no second
 * device and no inbox. Google is secondary. The magic link is still here —
 * it is the escape hatch for a forgotten password on a device with no
 * password manager — but it sits behind a text button rather than competing
 * for the same visual weight.
 */
export function LoginScreen({ initialError }: { initialError?: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [confirmSent, setConfirmSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [pending, startTransition] = useTransition();

  function run(action: (fd: FormData) => void) {
    return (formData: FormData) => {
      setError(null);
      startTransition(() => action(formData));
    };
  }

  const submitCredentials = run((formData) => {
    void (async () => {
      if (mode === 'signin') {
        const result = await signInWithPassword(formData);
        if (!result.ok) return setError(result.message);
        // replace, not push: the back button must not return to a login form
        // the user is already past.
        router.replace('/');
        router.refresh();
        return;
      }

      const result = await signUpWithPassword(formData);
      if (!result.ok) return setError(result.message);
      if (result.needsConfirmation) return setConfirmSent(result.email);
      router.replace('/');
      router.refresh();
    })();
  });

  const submitMagicLink = run((formData) => {
    void (async () => {
      const result = await sendMagicLink(formData);
      if (result.ok) setSent(result.email);
      else setError(result.message);
    })();
  });

  const notice = sent ?? confirmSent;

  return (
    <m.main
      variants={riseIn}
      initial="hidden"
      animate="shown"
      className="mx-auto flex min-h-dvh w-full max-w-[420px] flex-col px-6"
      style={{ paddingTop: 'max(44px, env(safe-area-inset-top))', paddingBottom: 24 }}
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
        <Illustration name="welcome" width={240} height={160} />

        <div className="flex flex-col gap-2">
          <h1
            className="m-0"
            style={{ fontSize: 32, lineHeight: 1.15, letterSpacing: '-0.01em', fontWeight: 700 }}
          >
            {mode === 'signin' ? 'Welcome to Taskify' : 'Create your account'}
          </h1>
          <p className="m-0" style={{ fontSize: 'var(--text-body)', color: 'var(--muted)' }}>
            {mode === 'signin'
              ? 'Sign in to keep your plan on every device.'
              : 'One account, every device, offline either way.'}
          </p>
        </div>

        {notice !== null ? (
          <div
            role="status"
            className="flex w-full flex-col gap-1.5 px-5 py-4 text-left"
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-card)',
            }}
          >
            <span style={{ fontSize: 'var(--text-block)', fontWeight: 600 }}>Check your email</span>
            <span style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)' }}>
              {sent !== null
                ? `A sign-in link is on its way to ${sent}. It opens Taskify straight back here.`
                : `Confirm your address at ${confirmSent} and you are in.`}
            </span>
            <button
              type="button"
              onClick={() => {
                setSent(null);
                setConfirmSent(null);
              }}
              className="self-start pt-1"
              style={{
                minHeight: 0,
                background: 'none',
                color: 'var(--accent)',
                fontSize: 'var(--text-meta)',
                fontWeight: 600,
              }}
            >
              Use a different email
            </button>
          </div>
        ) : (
          <div className="flex w-full flex-col gap-4">
            <form action={submitCredentials} className="flex flex-col gap-3">
              <input type="hidden" name="tz" value={browserTz()} />

              <AuthField
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="Email"
                value={email}
                onChange={setEmail}
              />
              <AuthField
                id="password"
                name="password"
                type="password"
                // The browser offers to save a new one on sign-up and fill the
                // saved one on sign-in. Getting this token wrong is why so many
                // apps fight the password manager.
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                placeholder={mode === 'signin' ? 'Password' : 'Password · 8 characters or more'}
                value={password}
                onChange={setPassword}
                minLength={mode === 'signup' ? 8 : undefined}
              />

              <AuthSubmit disabled={pending || !email.trim() || password.length === 0}>
                {pending
                  ? mode === 'signin'
                    ? 'Signing in…'
                    : 'Creating…'
                  : mode === 'signin'
                    ? 'Sign in'
                    : 'Create account'}
              </AuthSubmit>
            </form>

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'signin' ? 'signup' : 'signin');
                  setError(null);
                  setPassword('');
                }}
                style={{
                  background: 'none',
                  color: 'var(--accent)',
                  fontSize: 'var(--text-meta)',
                  fontWeight: 600,
                }}
              >
                {mode === 'signin' ? 'Create an account' : 'I already have an account'}
              </button>

              {mode === 'signin' ? (
                <Link
                  href="/forgot"
                  prefetch
                  style={{
                    color: 'var(--muted)',
                    fontSize: 'var(--text-meta)',
                    textDecoration: 'none',
                  }}
                >
                  Forgot password?
                </Link>
              ) : null}
            </div>

            <Divider />

            <form action={signInWithGoogle}>
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2.5"
                style={{
                  minHeight: 52,
                  borderRadius: 'var(--radius-pill)',
                  border: '1px solid var(--border)',
                  background: 'var(--surface)',
                  color: 'var(--ink)',
                  fontSize: 'var(--text-block)',
                  fontWeight: 600,
                }}
              >
                <GoogleMark />
                Continue with Google
              </button>
            </form>

            <form action={submitMagicLink}>
              <input type="hidden" name="email" value={email} />
              <input type="hidden" name="tz" value={browserTz()} />
              <button
                type="submit"
                disabled={pending || !email.trim()}
                className="w-full disabled:opacity-40"
                style={{
                  minHeight: 36,
                  background: 'none',
                  color: 'var(--muted)',
                  fontSize: 'var(--text-meta)',
                }}
              >
                Email me a sign-in link instead
              </button>
            </form>
          </div>
        )}

        {error !== null ? (
          <p
            role="alert"
            className="m-0"
            style={{ fontSize: 'var(--text-meta)', color: 'var(--on-tint)' }}
          >
            {error}
          </p>
        ) : null}
      </div>

      <p
        className="m-0 pt-6 text-center"
        style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}
      >
        By continuing you agree to the Terms and Privacy Policy.
      </p>
    </m.main>
  );
}
