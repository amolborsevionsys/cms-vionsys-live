import { env } from '../env';
import type { Role } from '../../types/user';

/**
 * The CMS session is the backend's own tokens, kept in httpOnly cookies on the CMS domain:
 * the browser never sees them, and server components and route handlers call the backend with them.
 * Works in both proxy.ts (request/response cookies) and route handlers.
 */

export const ACCESS_COOKIE = 'cms_access';
export const REFRESH_COOKIE = 'cms_refresh';
export const USER_COOKIE = 'cms_user';

/** Refresh the access token when it has less than this left, so a page never starts with a token about to expire. */
export const REFRESH_MARGIN_MS = 2 * 60 * 1000;

export type BackendRole = 'admin' | 'editor' | 'user';

export interface BackendUser {
  id: string;
  name: string;
  email: string;
  role: BackendRole;
}

export interface BackendTokens {
  accessToken: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

export interface SessionCookie {
  name: string;
  value: string;
  options: { httpOnly: true; secure: boolean; sameSite: 'lax'; path: '/'; maxAge: number };
}

/**
 * Backend roles shown with the CMS's role names. The backend enforces permissions; the CMS only
 * uses the role to show or hide actions. `editor` may publish and delete its own posts in the API,
 * which matches the CMS's CONTENT_MANAGER.
 */
export function toCmsRole(role: string): Role {
  if (role === 'admin') return 'SUPER_ADMIN';
  if (role === 'editor') return 'CONTENT_MANAGER';
  return 'VIEWER';
}

/** Expiry (ms since epoch) from a JWT's payload, without verifying it: the backend verifies. */
export function tokenExpiresAt(token: string | undefined): number | null {
  const payload = token?.split('.')[1];
  if (!payload) return null;
  try {
    const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof json.exp === 'number' ? json.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function needsRefresh(accessToken: string | undefined, now = Date.now()): boolean {
  const expiresAt = tokenExpiresAt(accessToken);
  return !expiresAt || expiresAt - now < REFRESH_MARGIN_MS;
}

const options = (maxAgeMs: number): SessionCookie['options'] => ({
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
  maxAge: Math.max(0, Math.floor(maxAgeMs / 1000)),
});

/** The three session cookies for a login or refresh answer. */
export function sessionCookies(user: BackendUser, tokens: BackendTokens, now = Date.now()): SessionCookie[] {
  const accessExpiresAt = tokenExpiresAt(tokens.accessToken) ?? now + 15 * 60 * 1000;
  const refreshExpiresAt = Date.parse(tokens.refreshTokenExpiresAt) || now + 7 * 24 * 60 * 60 * 1000;
  const profile = JSON.stringify({ id: user.id, name: user.name, email: user.email, role: user.role });
  return [
    { name: ACCESS_COOKIE, value: tokens.accessToken, options: options(accessExpiresAt - now) },
    { name: REFRESH_COOKIE, value: tokens.refreshToken, options: options(refreshExpiresAt - now) },
    { name: USER_COOKIE, value: profile, options: options(refreshExpiresAt - now) },
  ];
}

export function clearedSessionCookies(): SessionCookie[] {
  return [ACCESS_COOKIE, REFRESH_COOKIE, USER_COOKIE].map((name) => ({ name, value: '', options: options(0) }));
}

export function parseUserCookie(value: string | undefined): BackendUser | null {
  if (!value) return null;
  try {
    const user = JSON.parse(value) as Partial<BackendUser>;
    return user.id && user.role ? (user as BackendUser) : null;
  } catch {
    return null;
  }
}

interface AuthAnswer {
  user: BackendUser;
  tokens: BackendTokens;
}

/** POSTs credentials or a refresh token to the backend's auth endpoints. Null when the backend refuses. */
export async function callAuth(path: '/auth/login' | '/auth/refresh', body: Record<string, string>): Promise<
  { ok: true; answer: AuthAnswer } | { ok: false; status: number; message: string }
> {
  try {
    const res = await fetch(`${env.BACKEND_API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && json.data?.tokens) return { ok: true, answer: json.data as AuthAnswer };
    return { ok: false, status: res.status, message: json?.message || 'Authentication failed.' };
  } catch {
    return { ok: false, status: 503, message: `The CMS API is unreachable at ${env.BACKEND_API_URL}.` };
  }
}
