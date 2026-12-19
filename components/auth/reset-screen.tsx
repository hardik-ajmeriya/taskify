'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { m } from 'motion/react';
import { updatePassword } from '@/lib/actions/auth';
import { Illustration } from '@/components/shared/illustration';
import { AuthField, AuthSubmit } from '@/components/auth/auth-bits';
import { riseIn } from '@/lib/motion/presets';

/**
 * Set a new password.
 *
 * Reached only with the session that verifyOtp(type: 'recovery') established,
 * so the page itself is the proof of ownership. The confirm field is checked
 * on the server too — a mismatch caught only in the browser is not caught.
 */
export function ResetScreen({ email }: { email: string | null }) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(formData: FormData) {
    setError(null);
    startTransition(() => {
      void (async () => {
        const result = await updatePassword(formData);
        if (!result.ok) return setError(result.message);
        router.replace('/');
        router.refresh();
      })();
    });
  }

  const mismatch = confirm.length > 0 && password !== confirm;

  return (
    <m.main
      variants={riseIn}
      initial="hidden"
      animate="shown"
      className="mx-auto flex min-h-dvh w-full max-w-[420px] flex-col px-6"
      style={{ paddingTop: 'max(44px, env(safe-area-inset-top))', paddingBottom: 24 }}
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
        <Illustration name="capture" width={200} height={140} />

        <div className="flex flex-col gap-2">
          <h1 className="m-0" style={{ fontSize: 28, lineHeight: 1.15, fontWeight: 700 }}>
            Choose a new password
          </h1>
          <p className="m-0" style={{ fontSize: 'var(--text-body)', color: 'var(--muted)' }}>
            {email !== null ? `For ${email}.` : 'Eight characters or more.'} Everywhere else gets
            signed out.
          </p>
        </div>

        <form action={submit} className="flex w-full flex-col gap-3">
          <AuthField
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="New password · 8 characters or more"
            value={password}
            onChange={setPassword}
            minLength={8}
          />
          <AuthField
            id="confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            placeholder="Repeat it"
            value={confirm}
            onChange={setConfirm}
            minLength={8}
          />

          {mismatch ? (
            <p className="m-0 text-left" style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)' }}>
              Those two do not match yet.
            </p>
          ) : null}

          <AuthSubmit disabled={pending || password.length < 8 || mismatch}>
            {pending ? 'Saving…' : 'Set password and continue'}
          </AuthSubmit>
        </form>

        {error !== null ? (
          <p role="alert" className="m-0" style={{ fontSize: 'var(--text-meta)', color: 'var(--on-tint)' }}>
            {error}
          </p>
        ) : null}
      </div>
    </m.main>
  );
}
