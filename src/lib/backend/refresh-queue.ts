import { createHash } from 'node:crypto';
import { callAuth } from './session';

/**
 * One token renewal at a time per refresh token (server side).
 *
 * The backend rotates the refresh token on every use and treats a second use of an old one as theft: it
 * then revokes every session of that user ("Refresh token reuse detected"). When the access token runs out,
 * a page load sends several requests at once (the page, its data, API calls from components), and each
 * used to renew with the same refresh token: the first succeeded, the next ones were reuse, and the user
 * was signed out everywhere. Now:
 *  - requests that arrive together wait for the one renewal already running and share its result;
 *  - requests that arrive shortly after, still carrying the old cookie because the browser had not stored
 *    the new one yet, get that same result for a short while instead of presenting the old token again.
 *
 * In memory, so it covers one server instance. The browser queue (lib/client/api-queue.ts) renews once per
 * tab for whatever still gets a 401.
 */

type RefreshResult = Awaited<ReturnType<typeof callAuth>>;
type RefreshSuccess = Extract<RefreshResult, { ok: true }>;

/** How long a rotated token's result is handed to late requests. */
const REUSE_WINDOW_MS = 60_000;

const inFlight = new Map<string, Promise<RefreshResult>>();
const recent = new Map<string, { result: RefreshSuccess; at: number }>();

// Only a hash of the token is kept as the key.
const keyFor = (refreshToken: string) => createHash('sha256').update(refreshToken).digest('hex');

function prune(now: number) {
  for (const [key, entry] of recent) if (now - entry.at > REUSE_WINDOW_MS) recent.delete(key);
}

export function refreshSession(refreshToken: string): Promise<RefreshResult> {
  const now = Date.now();
  prune(now);
  const key = keyFor(refreshToken);

  const done = recent.get(key);
  if (done) return Promise.resolve(done.result);

  let pending = inFlight.get(key);
  if (!pending) {
    pending = callAuth('/auth/refresh', { refreshToken })
      .then((result) => {
        if (result.ok) recent.set(key, { result, at: Date.now() });
        return result;
      })
      .finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  return pending;
}

/** The backend refused the token itself (expired, revoked, unknown), as opposed to a network or server hiccup. */
export const isDefinitiveRefusal = (status: number) => status === 400 || status === 401 || status === 403;
