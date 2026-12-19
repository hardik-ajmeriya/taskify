/** Theme names, the cookie they live in, and the script that applies one. */

export const THEMES = ['daylight', 'graphite'] as const;
export type ThemeName = (typeof THEMES)[number];

export const THEME_COOKIE = 'taskify-theme';

/** Graphite is the canvas's launch page, so dark is the product default. */
export const DEFAULT_THEME: ThemeName = 'graphite';

export function isTheme(value: unknown): value is ThemeName {
  return typeof value === 'string' && (THEMES as readonly string[]).includes(value);
}

/**
 * Runs before first paint, blocking, in the document head. It is the reason
 * there is no flash: React never owns the theme, so there is no first render
 * in the wrong one to correct.
 *
 * It reads the cookie, and falls back to the OS preference on a first visit
 * rather than forcing dark on someone whose phone says light.
 *
 * Kept as a string because it must be inlined, and minified by hand because
 * it ships on every page load.
 */
export const THEME_SCRIPT = `(function(){try{
var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=([^;]*)/);
var t=m&&decodeURIComponent(m[1]);
if(t!=='daylight'&&t!=='graphite'){
t=window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)').matches?'daylight':'graphite';
}
if(t==='graphite'){document.documentElement.classList.add('dark');}
document.documentElement.dataset.theme=t;
}catch(e){document.documentElement.classList.add('dark');document.documentElement.dataset.theme='graphite';}})();`;
