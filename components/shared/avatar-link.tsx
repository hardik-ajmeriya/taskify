'use client';

import Link from 'next/link';
import { usePrefs } from '@/hooks/use-profile';

/**
 * The circled initial in the canvas's Inbox header — "H" for Hardik. It is the
 * way into Settings.
 *
 * The initial comes from the DISPLAY NAME, not the email. "hardikpt95@…" would
 * give the same letter by luck; "contact@studio.com" would give "C" for a
 * person called Priya.
 *
 * An OAuth picture is shown when there is one. It loads from the provider's
 * CDN, which the CSP allows explicitly rather than by opening img-src.
 */
export function AvatarLink() {
  const { displayName, avatarUrl } = usePrefs();
  const initial = (displayName ?? '?').trim().charAt(0).toUpperCase() || '?';

  return (
    <Link
      href="/settings"
      aria-label={displayName ? `Settings for ${displayName}` : 'Settings'}
      className="flex items-center justify-center overflow-hidden no-underline"
      style={{
        width: 36,
        height: 36,
        minHeight: 36,
        borderRadius: 'var(--radius-pill)',
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        color: 'var(--ink)',
        fontSize: 'var(--text-meta)',
        fontWeight: 600,
      }}
    >
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- a 36px avatar
        // from a provider CDN; next/image would add a remote loader config and
        // an optimisation round trip for no gain at this size.
        <img
          src={avatarUrl}
          alt=""
          width={36}
          height={36}
          referrerPolicy="no-referrer"
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : (
        initial
      )}
    </Link>
  );
}
