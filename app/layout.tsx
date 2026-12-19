import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import localFont from 'next/font/local';
import { MotionProvider } from '@/components/shared/motion-provider';
import { THEME_SCRIPT } from '@/lib/theme';
import { DevSwGuard } from '@/components/shared/dev-sw-guard';
import './globals.css';

/**
 * The four fonts, self-hosted.
 *
 * They were loaded from Google until a production build started failing with
 * "Cannot read properties of null (reading '1')" out of next/font's loader —
 * its regex against a response that was not the stylesheet it expected. The
 * font it blamed CHANGED between runs, which is a flaky fetch rather than a
 * bad config, and a build that needs fonts.googleapis.com to answer is a
 * build that fails on a bad connection or in a cold CI runner.
 *
 * Self-hosting also matches the CSP, which already says `font-src 'self'`,
 * and drops a third-party connection from every page load.
 *
 * One VARIABLE file per family, so a weight range costs nothing extra.
 * Run `npm run fonts` to fetch them; they are committed.
 */
const grotesk = localFont({
  src: './fonts/SpaceGrotesk.woff2',
  weight: '300 700',
  display: 'swap',
  variable: '--font-grotesk',
});

const inter = localFont({
  src: './fonts/Inter.woff2',
  weight: '100 900',
  display: 'swap',
  variable: '--font-inter',
});

/** Daylight only, so it is not preloaded. */
const jakarta = localFont({
  src: './fonts/PlusJakartaSans.woff2',
  weight: '200 800',
  display: 'swap',
  variable: '--font-jakarta',
  preload: false,
});

/** Meadow and Forest only. Carries an optical-size axis as well as weight. */
const newsreader = localFont({
  src: './fonts/Newsreader.woff2',
  weight: '200 800',
  display: 'swap',
  variable: '--font-newsreader',
  preload: false,
});

export const metadata: Metadata = {
  title: 'Taskify',
  description: 'Plan your day in two minutes.',
  applicationName: 'Taskify',
  /**
   * Without this there is no <link rel="manifest">, and Chrome will not
   * offer to install the app however complete the manifest file is. It was
   * sitting in public/ being served to nobody.
   */
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Taskify', statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false, date: false, address: false, email: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Pinch-zoom stays ON. The design is a 390px single column so zooming
  // sideways is not much use — but blocking it is a WCAG 1.4.4 failure, and
  // someone who needs to magnify a 13px timestamp is exactly the person a
  // planner should not fight.
  userScalable: true,
  viewportFit: 'cover',
  // themeColor is deliberately NOT set here. Next would emit one meta tag
  // per prefers-color-scheme, and this app has four themes that do not
  // follow the OS setting. THEME_SCRIPT writes a single tag from THEME_BG
  // before first paint, and the picker keeps it current.
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The nonce middleware minted for this request. Without it on the tag, the
  // theme script is blocked by our own CSP and never runs.
  const nonce = (await headers()).get('x-nonce') ?? undefined;

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${grotesk.variable} ${inter.variable} ${jakarta.variable} ${newsreader.variable}`}
    >
      <head>
        {/* Blocking, before paint. Not animated, which is exactly why there is
            no flash. Needs a CSP nonce rather than a blanket unsafe-inline —
            see middleware.ts. */}
        {/* suppressHydrationWarning because browsers deliberately hide the
            nonce attribute from the DOM after parsing — getAttribute('nonce')
            returns "" — so React always sees a mismatch against the server
            HTML. The attribute is doing its job; only the comparison is wrong. */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }}
        />
      </head>
      <body>
        {process.env.NODE_ENV === 'development' ? <DevSwGuard /> : null}
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
