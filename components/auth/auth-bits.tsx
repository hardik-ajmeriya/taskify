'use client';

/**
 * The parts the three auth screens share.
 *
 * Extracted the moment there were three of them rather than one: a sign-in
 * field and a reset field that drift apart by two pixels is the kind of thing
 * nobody notices and everybody feels.
 */

/**
 * The browser's timezone, for the profiles row.
 *
 * It has to be read HERE, in the client, and posted. Reading it inside the
 * Server Action gives the server's zone — UTC in production — and silently
 * puts every new account's day boundary in the wrong place.
 */
export function browserTz(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  } catch {
    return 'Asia/Kolkata';
  }
}

export function AuthField({
  id,
  name,
  type,
  autoComplete,
  placeholder,
  value,
  onChange,
  minLength,
}: {
  id: string;
  name: string;
  type: 'email' | 'password';
  autoComplete: string;
  placeholder: string;
  value: string;
  onChange: (next: string) => void;
  minLength?: number;
}) {
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {placeholder}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        inputMode={type === 'email' ? 'email' : undefined}
        required
        minLength={minLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-4 outline-none"
        style={{
          minHeight: 52,
          borderRadius: 'var(--radius-card)',
          border: '1px solid var(--border)',
          background: 'var(--surface)',
          color: 'var(--ink)',
          fontSize: 'var(--text-block)',
        }}
      />
    </>
  );
}

export function AuthSubmit({
  disabled,
  children,
}: {
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="submit"
      disabled={disabled}
      className="w-full disabled:opacity-50"
      style={{
        minHeight: 52,
        borderRadius: 'var(--radius-pill)',
        background: 'var(--accent)',
        color: 'var(--on-accent)',
        fontSize: 'var(--text-block)',
        fontWeight: 600,
      }}
    >
      {children}
    </button>
  );
}

export function Divider() {
  return (
    <div
      aria-hidden
      className="flex items-center gap-3"
      style={{ color: 'var(--muted)', fontSize: 'var(--text-small)' }}
    >
      <span className="flex-1" style={{ borderTop: '1px solid var(--border)' }} />
      or
      <span className="flex-1" style={{ borderTop: '1px solid var(--border)' }} />
    </div>
  );
}

export function GoogleMark() {
  return (
    <svg aria-hidden width="18" height="18" viewBox="0 0 48 48">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.4 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.2 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.2-.4-4.6H24v9.1h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.2 5.6c4.2-3.9 6.6-9.7 6.6-17z" />
      <path fill="#FBBC05" d="M10.5 28.7a14.4 14.4 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.2-5.6c-2 1.4-4.6 2.2-8.7 2.2-6.3 0-11.6-3.7-13.5-9.1l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}
