'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { m } from 'motion/react';
import { requestPasswordReset } from '@/lib/actions/auth';
import { Illustration } from '@/components/shared/illustration';
import { AuthField, AuthSubmit } from '@/components/auth/auth-bits';
import { riseIn } from '@/lib/motion/presets';

/**
 * Ask for a reset link.
 *
 * The confirmation is shown for ANY well-formed address, including ones with
 * no account. That is not politeness — an unauthenticated endpoint that says
 * "no account with that email" tells anyone who asks which addresses are
 * registered.
 */
export function ForgotScreen({ initialError }: { initialError?: string }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [pending, startTransition] = useTransition();

  function submit(formData: FormData) {
    setError(null);
    startTransition(() => {
      void (async () => {
        const result = await requestPasswordReset(formData);
        if (result.ok) setSent(result.email);
        else setError(result.message);
      })();
    });
  }

  return (
    <m.main
      variants={riseIn}
      initial="hidden"
      animate="shown"
      className="mx-auto flex min-h-dvh w-full max-w-[420px] flex-col px-6"
      style={{ paddingTop: 'max(44px, env(safe-area-inset-top))', paddingBottom: 24 }}
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
        <Illustration name="reminders" width={200} height={140} />

        <div className="flex flex-col gap-2">
          <h1 className="m-0" style={{ fontSize: 28, lineHeight: 1.15, fontWeight: 700 }}>
            Reset your password
          </h1>
          <p className="m-0" style={{ fontSize: 'var(--text-body)', color: 'var(--muted)' }}>
            We will email you a link that sets a new one.
          </p>
        </div>

        {sent !== null ? (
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
              If {sent} has an account, a reset link is on its way. The link works once and
              expires in an hour.
            </span>
          </div>
        ) : (
          <form action={submit} className="flex w-full flex-col gap-3">
            <AuthField
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="Email"
              value={email}
              onChange={setEmail}
            />
            <AuthSubmit disabled={pending || !email.trim()}>
              {pending ? 'Sending…' : 'Send reset link'}
            </AuthSubmit>
          </form>
        )}

        {error !== null ? (
          <p role="alert" className="m-0" style={{ fontSize: 'var(--text-meta)', color: 'var(--on-tint)' }}>
            {error}
          </p>
        ) : null}

        <Link
          href="/login"
          style={{ color: 'var(--accent)', fontSize: 'var(--text-meta)', fontWeight: 600, textDecoration: 'none' }}
        >
          Back to sign in
        </Link>
      </div>
    </m.main>
  );
}
