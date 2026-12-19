'use client';

import { THEMES, THEME_COOKIE, type ThemeName } from '@/lib/theme';

/**
 * The theme switch. Controlled, because the theme now lives on the profile and
 * follows the user between devices — this component owns the cookie and the
 * class, the caller owns the save.
 *
 * The cookie has to move with the profile: it is what the blocking script
 * reads before first paint, so leaving it behind means the next load flashes
 * the old theme.
 *
 * Not animated. Cross-fading two whole palettes looks like a bug, and the
 * reason there is no flash anywhere is that nothing here animates.
 */
export function ThemeToggle({
  value,
  onChange,
}: {
  value: ThemeName;
  onChange: (next: ThemeName) => void;
}) {
  function choose(next: ThemeName) {
    document.documentElement.dataset.theme = next;
    document.documentElement.classList.toggle('dark', next === 'graphite');
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    onChange(next);
  }

  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className="flex gap-1 p-1"
      style={{ background: 'var(--surface)', borderRadius: 'var(--radius-pill)' }}
    >
      {THEMES.map((name) => {
        const active = value === name;
        return (
          <button
            key={name}
            role="radio"
            aria-checked={active}
            onClick={() => choose(name)}
            className="flex-1 px-4 capitalize"
            style={{
              minHeight: 40,
              borderRadius: 'var(--radius-pill)',
              background: active ? 'var(--accent)' : 'transparent',
              color: active ? 'var(--on-accent)' : 'var(--muted)',
              fontSize: 'var(--text-block)',
              fontWeight: 600,
            }}
          >
            {name}
          </button>
        );
      })}
    </div>
  );
}
