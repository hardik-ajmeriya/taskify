import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { Inter, Newsreader, Plus_Jakarta_Sans, Space_Grotesk } from 'next/font/google';
import { MotionProvider } from '@/components/shared/motion-provider';
import { THEME_SCRIPT } from '@/lib/theme';
import { DevSwGuard } from '@/components/shared/dev-sw-guard';
import './globals.css';

/*
 * Three families across two themes. Graphite is the default, so its two load
 * eagerly and Plus Jakarta Sans does not — a user who never switches theme
 * never downloads it. Switching costs one lazy fetch, which is the trade we
 * chose over preloading all three.
 */
const grotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['500', '600'],
  display: 'swap',
  variable: '--font-grotesk',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  display: 'swap',
  variable: '--font-inter',
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-jakarta',
  preload: false,
});

/**
 * Meadow and Forest only — a serif, so it is never preloaded either.
 *
 * Loaded as a VARIABLE font with no `weight`. Newsreader carries an optical
 * size axis as well as weight, and asking next/font for static instances of
 * a font shaped like that fails while parsing the stylesheet, with
 * "Cannot read properties of null (reading '1')" out of the Google loader —
 * an error that names neither the font nor the cause.
 *
 * `axes: ['opsz']` keeps the optical sizing the design relies on; the
 * variable range covers 500 and 600 without asking for them by name.
 */
const newsreader = Newsreader({
  subsets: ['latin'],
  axes: ['opsz'],
  display: 'swap',
  variable: '--font-newsreader',
  preload: false,
});

export const metadata: Metadata = {
  title: 'Taskify',
  description: 'Plan your day in two minutes.',
  applicationName: 'Taskify',
  appleWebApp: { capable: true, title: 'Taskify', statusBarStyle: 'black-translucent' },
  formatDetection: { telephone: false, date: false, address: false, email: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  // The design is a 390px single column; zooming it sideways helps nobody.
  userScalable: false,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#111315' },
  ],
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
