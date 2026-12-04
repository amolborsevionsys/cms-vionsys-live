/**
 * Browser request queue for the CMS API: no request is lost when the session runs out.
 *
 * Wraps window.fetch for same-origin /api/cms/* calls (sign-in, sign-out and renewal excluded):
 *  - 401 (session ended or token expired): the request waits in a queue while ONE renewal runs for the
 *    whole tab, then it is sent again. If the session cannot be renewed (the refresh token expired or was
 *    revoked), the user is asked to sign in again in another tab; queued requests (autosaves included)
 *    wait for that and are sent afterwards. Refused requests never ran, so sending them again is safe.
 *  - GET requests that fail to arrive (network error, 502/503/504) are retried after 2 s, 4 s and 8 s.
 *    Writes are not repeated on those errors: they may have been carried out already.
 *
 * Installed once, when this module is first imported in the browser (before any component fetches).
 */

const RETRY_DELAYS_MS = [2_000, 4_000, 8_000] as const;
const RETRYABLE_STATUS = new Set([502, 503, 504]);
/** Renew-and-replay rounds per request before its 401 is handed back to the caller. */
const MAX_AUTH_ROUNDS = 3;

export const SESSION_EXPIRED_EVENT = 'cms:session-expired';
export interface SessionExpiredDetail {
  /** Call after signing in again: the queued requests are then sent. */
  resume: () => void;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let originalFetch: typeof fetch;
let renewal: Promise<void> | null = null;

/** Waits until the user has signed in again (the session-expired dialog calls `resume`). */
function waitForSignIn(): Promise<void> {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent<SessionExpiredDetail>(SESSION_EXPIRED_EVENT, { detail: { resume: resolve } }));
  });
}

/** One renewal for the whole tab; every refused request waits for the same one. */
function renewSession(): Promise<void> {
  renewal ??= (async () => {
    for (let attempt = 0; ; attempt++) {
      const res = await originalFetch('/api/cms/auth/refresh', { method: 'POST', credentials: 'same-origin' }).catch(() => null);
      if (res?.ok) return;
      if (res && (res.status === 401 || res.status === 403)) {
        await waitForSignIn();
        return;
      }
      // Backend unreachable for now: keep the session and try again, backing off up to 15 s.
      await sleep(Math.min(2_000 * 2 ** attempt, 15_000));
    }
  })().finally(() => {
    renewal = null;
  });
  return renewal;
}

function isQueued(input: RequestInfo | URL): boolean {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const url = new URL(raw, window.location.href);
  return url.origin === window.location.origin && url.pathname.startsWith('/api/cms/') && !url.pathname.startsWith('/api/cms/auth/');
}

async function queuedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (!isQueued(input)) return originalFetch(input, init);

  // A Request object or a stream body can be read only once, so those are sent as they are.
  const replayable = !(input instanceof Request) && !(typeof ReadableStream !== 'undefined' && init?.body instanceof ReadableStream);
  if (!replayable) return originalFetch(input, init);

  const method = (init?.method ?? 'GET').toUpperCase();
  const idempotent = method === 'GET' || method === 'HEAD';

  for (let authRound = 0, attempt = 0; ; ) {
    let res: Response;
    try {
      res = await originalFetch(input, init);
    } catch (error) {
      // Aborted by the caller: not ours to retry.
      if (init?.signal?.aborted || !idempotent || attempt >= RETRY_DELAYS_MS.length) throw error;
      await sleep(RETRY_DELAYS_MS[attempt++]);
      continue;
    }

    if (res.status === 401 && authRound < MAX_AUTH_ROUNDS) {
      authRound++;
      await renewSession();
      continue;
    }
    if (RETRYABLE_STATUS.has(res.status) && (idempotent || (await isRenewalHiccup(res))) && attempt < RETRY_DELAYS_MS.length) {
      await sleep(RETRY_DELAYS_MS[attempt++]);
      continue;
    }
    return res;
  }
}

/** The proxy's "could not renew just now" answer: the request never ran, so even a write can be resent. */
async function isRenewalHiccup(res: Response): Promise<boolean> {
  const body = await res
    .clone()
    .json()
    .catch(() => null);
  return body?.error?.code === 'SESSION_RENEWAL_FAILED';
}

type QueueWindow = Window & { __cmsApiQueue?: boolean };

if (typeof window !== 'undefined' && !(window as QueueWindow).__cmsApiQueue) {
  (window as QueueWindow).__cmsApiQueue = true;
  originalFetch = window.fetch.bind(window);
  window.fetch = queuedFetch;
}
