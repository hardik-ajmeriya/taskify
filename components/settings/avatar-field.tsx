'use client';

import { useRef, useState } from 'react';
import { removeAvatar, uploadAvatar } from '@/lib/avatar';

/**
 * Avatar + name, together, because they are one idea: who the app thinks you
 * are. Tapping the picture opens the file picker.
 *
 * The preview switches to the new picture the moment it is chosen, before the
 * upload finishes. On a slow connection the alternative is tapping a button
 * and watching nothing happen for four seconds.
 */
export function AvatarField({
  userId,
  name,
  avatarUrl,
  onName,
  onAvatar,
}: {
  userId: string;
  name: string | null;
  avatarUrl: string | null;
  onName: (name: string | null) => void;
  onAvatar: (url: string | null) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(name ?? '');
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The profile arrives after first paint, so the field follows it — but only
  // when the user is not mid-edit, or their typing gets overwritten.
  const [touched, setTouched] = useState(false);
  if (!touched && (name ?? '') !== draft && document.activeElement?.id !== 'display-name') {
    setDraft(name ?? '');
  }

  const shown = preview ?? avatarUrl;
  const initial = (draft || '?').trim().charAt(0).toUpperCase() || '?';

  async function choose(file: File) {
    setError(null);
    const localUrl = URL.createObjectURL(file);
    setPreview(localUrl);
    setBusy(true);
    try {
      const result = await uploadAvatar(file, userId);
      if (result.ok) {
        onAvatar(result.url);
        setPreview(null); // the real URL takes over
      } else {
        setPreview(null);
        setError(result.message);
      }
    } finally {
      setBusy(false);
      URL.revokeObjectURL(localUrl);
    }
  }

  async function clear() {
    setError(null);
    setBusy(true);
    try {
      const result = await removeAvatar(userId);
      if (!result.ok) setError(result.message);
      else onAvatar(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          aria-label={shown ? 'Change your picture' : 'Add a picture'}
          className="relative flex shrink-0 items-center justify-center overflow-hidden"
          style={{
            width: 56,
            height: 56,
            minHeight: 56,
            borderRadius: 'var(--radius-pill)',
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            color: 'var(--ink)',
            fontSize: 20,
            fontWeight: 600,
            opacity: busy ? 0.6 : 1,
          }}
        >
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element -- a 56px
            // avatar; next/image would add a remote loader and a round trip
            // for no gain at this size.
            <img
              src={shown}
              alt=""
              width={56}
              height={56}
              referrerPolicy="no-referrer"
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            initial
          )}
        </button>

        <label htmlFor="display-name" className="sr-only">
          Your name
        </label>
        <input
          id="display-name"
          value={draft}
          onChange={(e) => {
            setTouched(true);
            setDraft(e.target.value);
          }}
          onBlur={() => {
            setTouched(false);
            const trimmed = draft.trim();
            if (trimmed === (name ?? '')) return;
            onName(trimmed || null);
          }}
          placeholder="Your name"
          maxLength={80}
          className="w-full px-4 outline-none"
          style={{
            minHeight: 44,
            borderRadius: 'var(--radius-control)',
            border: '1px solid var(--border)',
            background: 'var(--surface)',
            color: 'var(--ink)',
            fontSize: 'var(--text-block)',
          }}
        />
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Reset first, or picking the same file twice fires no change event.
          e.target.value = '';
          if (file) void choose(file);
        }}
      />

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          style={{
            minHeight: 36,
            background: 'none',
            color: 'var(--accent)',
            fontSize: 'var(--text-meta)',
            fontWeight: 600,
          }}
        >
          {busy ? 'Uploading…' : shown ? 'Change picture' : 'Add a picture'}
        </button>
        {shown && !busy ? (
          <button
            type="button"
            onClick={() => void clear()}
            style={{
              minHeight: 36,
              background: 'none',
              color: 'var(--muted)',
              fontSize: 'var(--text-meta)',
            }}
          >
            Remove
          </button>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="m-0" style={{ fontSize: 'var(--text-small)', color: 'var(--on-tint)' }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
