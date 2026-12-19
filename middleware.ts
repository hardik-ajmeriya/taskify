import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';

/**
 * Two jobs: refresh the session cookie, and set a CSP that does not open the
 * door for one inline script.
 *
 * The theme script has to be inline and blocking — that is what stops the
 * flash — so it gets a per-request nonce. `unsafe-inline` would have been one
 * line shorter and would have allowed every injected script in the app.
 */
export async function middleware(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');

  const isDev = process.env.NODE_ENV === 'development';

  const csp = [
    `default-src 'self'`,
    // 'strict-dynamic' lets Next's nonced bootstrap load the rest of the
    // chunks. In development the react-refresh runtime evaluates strings, so
    // dev needs 'unsafe-eval' — production must never have it.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'unsafe-inline'`, // Tailwind and inline style attributes
    // Named hosts for OAuth avatars, rather than opening img-src to the web.
    `img-src 'self' blob: data: https://lh3.googleusercontent.com https://*.supabase.co`,
    `font-src 'self'`,
    // EXPLICIT, and not left to fall back.
    //
    // worker-src falls back to child-src, then script-src, then default-src.
    // script-src here carries 'strict-dynamic', which makes CSP ignore every
    // host-source in it — including 'self'. So the fallback would resolve to
    // a script-src that allows nothing by host, and /sw.js would be blocked
    // with an error that points at script-src rather than at the worker.
    `worker-src 'self'`,
    `manifest-src 'self'`,
    // The dev server's HMR socket, and Supabase.
    `connect-src 'self' ${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''}${isDev ? ' ws: wss:' : ''}`,
    `frame-ancestors 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
  ].join('; ');

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  // Next reads the CSP off the REQUEST headers to nonce its own script tags.
  // Setting it only on the response leaves every Next script unnonced, which
  // blocks hydration entirely.
  requestHeaders.set('Content-Security-Policy', csp);

  let response = NextResponse.next({ request: { headers: requestHeaders } });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request: { headers: requestHeaders } });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Refreshes the session if it is close to expiring.
  const { data: auth } = await supabase.auth.getUser();

  // The gate. Kept in middleware rather than in each page so a new route is
  // protected by existing, not by someone remembering to add a check.
  const path = request.nextUrl.pathname;
  const isPublic =
    path.startsWith('/login') ||
    // The carousel is deliberately pre-login: showing what the app does costs
    // a visitor nothing, and asking for an email first is how you lose them.
    path.startsWith('/welcome') ||
    // Both halves of the reset flow. /forgot is obvious — a locked-out user
    // has no session by definition. /reset is public so that an expired or
    // reused link lands on "ask for a new one" rather than on a bare sign-in
    // form that does not explain itself; the page checks for the recovery
    // session itself and sends them on.
    path.startsWith('/forgot') ||
    path.startsWith('/reset') ||
    path.startsWith('/api/auth') ||
    path.startsWith('/legal');

  if (!auth.user && !isPublic) {
    const to = request.nextUrl.clone();
    to.pathname = '/login';
    // Come back to where they were trying to go.
    if (path !== '/') to.searchParams.set('next', path);
    return NextResponse.redirect(to);
  }

  if (auth.user && path.startsWith('/login')) {
    const to = request.nextUrl.clone();
    to.pathname = request.nextUrl.searchParams.get('next') ?? '/today';
    to.search = '';
    return NextResponse.redirect(to);
  }

  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('x-nonce', nonce);
  return response;
}

export const config = {
  matcher: [
    // Everything except static assets and the icons, which need no session.
    '/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2)$).*)',
  ],
};
