/** Theme names, the cookie they live in, and the script that applies one. */

export const THEMES = ['daylight', 'graphite', 'meadow', 'forest'] as const;
export type ThemeName = (typeof THEMES)[number];

/** The two that need Tailwind's `dark:` variant and a dark colour-scheme. */
export const DARK_THEMES: readonly ThemeName[] = ['graphite', 'forest'];

/**
 * Each theme's background, for the browser/OS chrome.
 *
 * The manifest can only carry ONE theme_color, so an installed PWA would show
 * a near-black status bar to someone using Daylight. These keep the meta tag
 * in step with the theme instead. Literals, because the tag is written before
 * the stylesheet is parsed.
 */
export const THEME_BG: Record<ThemeName, string> = {
  daylight: '#ffffff',
  graphite: '#111315',
  meadow: '#f6f3ec',
  forest: '#0f1512',
};

/** For the Settings chips, in the order the canvas presents the directions. */
export const THEME_LABELS: Record<ThemeName, string> = {
  daylight: 'Daylight',
  graphite: 'Graphite',
  meadow: 'Meadow',
  forest: 'Forest',
};

export const THEME_COOKIE = 'taskify-theme';

/** Graphite is the canvas's launch page, so dark is the product default. */
export const DEFAULT_THEME: ThemeName = 'graphite';

export function isTheme(value: unknown): value is ThemeName {
  return typeof value === 'string' && (THEMES as readonly string[]).includes(value);
}

export function isDarkTheme(theme: ThemeName): boolean {
  return DARK_THEMES.includes(theme);
}

/**
 * Runs before first paint, blocking, in the document head. It is the reason
 * there is no flash: React never owns the theme, so there is no first render
 * in the wrong one to correct.
 *
 * It reads the cookie, and falls back to the OS preference on a first visit
 * rather than forcing dark on someone whose phone says light.
 *
 * With four themes the valid set and the dark set are both injected from the
 * constants above, so adding a fifth never means remembering to edit a string
 * literal in two places.
 *
 * Kept as a string because it must be inlined, and minified by hand because
 * it ships on every page load.
 */
export const THEME_SCRIPT = `(function(){try{
var V=${JSON.stringify(THEMES)},D=${JSON.stringify(DARK_THEMES)};
var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=([^;]*)/);
var t=m&&decodeURIComponent(m[1]);
if(V.indexOf(t)<0){
t=window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)').matches?'daylight':'${DEFAULT_THEME}';
}
if(D.indexOf(t)>=0){document.documentElement.classList.add('dark');}
document.documentElement.dataset.theme=t;
var B=${JSON.stringify(THEME_BG)},e1=document.querySelector('meta[name="theme-color"]');
if(!e1){e1=document.createElement('meta');e1.name='theme-color';document.head.appendChild(e1);}
e1.content=B[t];
}catch(e){document.documentElement.classList.add('dark');document.documentElement.dataset.theme='${DEFAULT_THEME}';}})();`;
