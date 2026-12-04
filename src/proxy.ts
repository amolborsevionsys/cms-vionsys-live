import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  clearedSessionCookies,
  needsRefresh,
  sessionCookies,
  type SessionCookie,
} from './lib/backend/session';
import { isDefinitiveRefusal, refreshSession } from './lib/backend/refresh-queue';

/**
 * Session gate for the CMS (Next 16 proxy, Node.js runtime).
 *  - Signed-out visitors go to /login (pages) or get a 401 (/api/cms routes).
 *  - Shortly before the backend access token expires, it is renewed with the refresh token and the new
 *    cookies are passed both to the page being rendered and back to the browser.
 *  - Link prefetches never renew, and requests renewing at the same moment share one renewal
 *    (lib/backend/refresh-queue.ts): the backend rotates refresh tokens and treats a reused one as theft,
 *    revoking every session, so parallel renewals used to sign the user out.
 */

const isPrefetch = (request: NextRequest) =>
  request.headers.has('next-router-prefetch') || request.headers.get('purpose') === 'prefetch';

/** Request headers whose Cookie header carries the renewed session, so this render already uses it. */
function withCookies(request: NextRequest, cookies: SessionCookie[]): Headers {
  const jar = new Map(request.cookies.getAll().map((c) => [c.name, c.value]));
  for (const cookie of cookies) jar.set(cookie.name, cookie.value);
  const headers = new Headers(request.headers);
  headers.set('cookie', [...jar].map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('; '));
  return headers;
}

function setAll(response: NextResponse, cookies: SessionCookie[]) {
  for (const cookie of cookies) response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}

function signedOut(request: NextRequest, isApi: boolean) {
  const response = isApi
    ? NextResponse.json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Your session has ended. Sign in again.' } }, { status: 401 })
    : NextResponse.redirect(new URL('/login', request.url));
  return setAll(response, clearedSessionCookies());
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const isApi = path.startsWith('/api/cms');
  const isLoginPage = path.startsWith('/login');
  const access = request.cookies.get(ACCESS_COOKIE)?.value;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;

  let renewed: SessionCookie[] | null = null;
  if (refresh && !isLoginPage && !isPrefetch(request) && needsRefresh(access)) {
    // Shared with every other request renewing the same token right now (see refresh-queue.ts).
    const result = await refreshSession(refresh);
    if (result.ok) renewed = sessionCookies(result.answer.user, result.answer.tokens);
    else if (!access) {
      // Sign out only when the backend refused the token. A network or server hiccup keeps the session:
      // API calls get a 503 the browser queue retries, and pages render (their data calls show the error).
      if (isDefinitiveRefusal(result.status)) return signedOut(request, isApi);
      if (isApi) {
        return NextResponse.json(
          { success: false, error: { code: 'SESSION_RENEWAL_FAILED', message: 'Could not renew your session just now. Retrying…' } },
          { status: 503 }
        );
      }
    }
  }

  const isSignedIn = Boolean(renewed || access || refresh);
  if (!isSignedIn && !isLoginPage) return signedOut(request, isApi);
  if (isSignedIn && isLoginPage) return NextResponse.redirect(new URL('/dashboard', request.url));

  if (!renewed) return NextResponse.next();
  return setAll(NextResponse.next({ request: { headers: withCookies(request, renewed) } }), renewed);
}

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/blogs/:path*',
    '/case-studies/:path*',
    '/media/:path*',
    '/seo-tools/:path*',
    '/settings/:path*',
    '/login',
    // Every CMS route handler except sign-in and sign-out.
    '/api/cms/((?!auth/).*)',
  ],
};
