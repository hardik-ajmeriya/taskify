/**
 * Download the four fonts once, so the build never touches the network.
 *
 *   npm run fonts
 *
 * Why self-host at all:
 *
 *   The build was failing with "Cannot read properties of null (reading
 *   '1')" out of next/font's Google loader — its regex against a response
 *   that was not the stylesheet it expected. The failing font MOVED between
 *   runs, which is the signature of a flaky fetch rather than a bad config.
 *   A production build that needs fonts.googleapis.com to answer is a build
 *   that fails on a bad connection, in a CI runner, or on a plane.
 *
 *   It also matches the CSP, which already says `font-src 'self'`, and it
 *   drops a third-party connection from every page load.
 *
 * One VARIABLE file per family rather than one per weight: four files
 * instead of eleven, and every weight in between comes free.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'app', 'fonts');

/** A browser UA, or Google serves ttf instead of woff2. */
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

const FONTS = [
  { file: 'SpaceGrotesk.woff2', query: 'Space+Grotesk:wght@300..700' },
  { file: 'Inter.woff2', query: 'Inter:wght@100..900' },
  { file: 'PlusJakartaSans.woff2', query: 'Plus+Jakarta+Sans:wght@200..800' },
  { file: 'Newsreader.woff2', query: 'Newsreader:opsz,wght@6..72,200..800' },
];

async function get(url, as) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return as === 'buffer' ? Buffer.from(await res.arrayBuffer()) : res.text();
}

/**
 * Google's stylesheet carries one @font-face per subset, each preceded by a
 * comment naming it. We want latin only — latin-ext and cyrillic would
 * triple the bytes for an app that ships in English.
 */
function latinUrl(css) {
  const blocks = css.split('/*').map((b) => `/*${b}`);
  const latin = blocks.find((b) => b.startsWith('/* latin */'));
  const match = /src:\s*url\((https:[^)]+\.woff2)\)/.exec(latin ?? '');
  if (match === null) throw new Error('No latin woff2 in the stylesheet');
  return match[1];
}

await mkdir(OUT, { recursive: true });

for (const { file, query } of FONTS) {
  const css = await get(`https://fonts.googleapis.com/css2?family=${query}&display=swap`, 'text');
  const bytes = await get(latinUrl(css), 'buffer');
  await writeFile(join(OUT, file), bytes);
  console.log(`${file.padEnd(24)} ${(bytes.length / 1024).toFixed(1)} KB`);
}

console.log('\nDone. Commit app/fonts so the build never needs the network again.');
