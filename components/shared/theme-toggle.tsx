'use client';

import {
  THEMES,
  THEME_BG,
  THEME_COOKIE,
  THEME_LABELS,
  isDarkTheme,
  type ThemeName,
} from '@/lib/theme';

/**
 * The theme switch. Controlled, because the theme lives on the profile and
 * follows the user between devices — this component owns the cookie and the
 * class, the caller owns the save.
 *
 * The cookie has to move with the profile: it is what the blocking script
 * reads before first paint, so leaving it behind means the next load flashes
 * the old theme.
 *
 * A 2x2 grid rather than a pill row. Four names in one row at 375px leaves
 * about 80px each, which is narrower than "Graphite" wants, and a theme
 * picker that cannot show you the colour is asking you to guess.
 *
 * Not animated. Cross-fading two whole palettes looks like a bug, and the
 * reason there is no flash anywhere is that nothing here animates.
 */

/** The accent and ground of each theme, for the swatch. Literals on purpose:
 *  a swatch has to show the theme you are NOT in, so it cannot use var(). */
const SWATCH: Record<ThemeName, { ground: string; accent: string }> = {
  daylight: { ground: '#ffffff', accent: '#2357d9' },
  graphite: { ground: '#111315', accent: '#f2a93b' },
  meadow: { ground: '#f6f3ec', accent: '#2f6b4f' },
  forest: { ground: '#0f1512', accent: '#4fa97a' },
};

export function ThemeToggle({
  value,
  onChange,
}: {
  value: ThemeName;
  onChange: (next: ThemeName) => void;
}) {
  function choose(next: ThemeName) {
    document.documentElement.dataset.theme = next;
    document.documentElement.classList.toggle('dark', isDarkTheme(next));
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    // Keep the OS chrome in step. The manifest carries one theme_color, so
    // without this an installed Daylight user gets a near-black status bar.
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', THEME_BG[next]);
    onChange(next);
  }

  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className="grid gap-2"
      style={{ gridTemplateColumns: '1fr 1fr' }}
    >
      {THEMES.map((name) => {
        const active = value === name;
        const swatch = SWATCH[name];
        return (
          <button
            key={name}
            role="radio"
            aria-checked={active}
            onClick={() => choose(name)}
            className="hoverable flex items-center gap-2.5 px-3"
            style={{
              minHeight: 48,
              borderRadius: 'var(--radius-control)',
              background: active ? 'var(--accent-tint)' : 'var(--surface)',
              border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
              color: active ? 'var(--on-tint)' : 'var(--ink)',
              fontSize: 'var(--text-block)',
              fontWeight: 600,
            }}
          >
            <span
              aria-hidden
              className="flex items-center justify-center"
              style={{
                width: 22,
                height: 22,
                borderRadius: '50%',
                flex: 'none',
                background: swatch.ground,
                border: '1px solid color-mix(in srgb, var(--ink) 20%, transparent)',
              }}
            >
              <span
                style={{ width: 10, height: 10, borderRadius: '50%', background: swatch.accent }}
              />
            </span>
            {THEME_LABELS[name]}
          </button>
        );
      })}
    </div>
  );
}
