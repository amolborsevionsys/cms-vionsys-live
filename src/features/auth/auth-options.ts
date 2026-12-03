import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { SessionPayload } from '../../types/user';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  USER_COOKIE,
  clearedSessionCookies,
  parseUserCookie,
  sessionCookies,
  toCmsRole,
  type BackendTokens,
  type BackendUser,
} from '../../lib/backend/session';

/**
 * The signed-in user, read from the session cookies the backend login set (lib/backend/session.ts).
 * The backend verifies every request's token; this only says who is signed in, for the UI.
 */
export async function getSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  const hasToken = Boolean(store.get(ACCESS_COOKIE)?.value || store.get(REFRESH_COOKIE)?.value);
  const user = parseUserCookie(store.get(USER_COOKIE)?.value);
  if (!hasToken || !user) return null;
  return { userId: user.id, email: user.email, name: user.name, role: toCmsRole(user.role) };
}

export function attachSession(response: NextResponse, user: BackendUser, tokens: BackendTokens): NextResponse {
  for (const cookie of sessionCookies(user, tokens)) response.cookies.set(cookie.name, cookie.value, cookie.options);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export function clearSession(response: NextResponse): NextResponse {
  for (const cookie of clearedSessionCookies()) response.cookies.set(cookie.name, cookie.value, cookie.options);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
