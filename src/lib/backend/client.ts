import { cookies } from 'next/headers';
import { env } from '../env';
import { ACCESS_COOKIE } from './session';

/**
 * Server-side client for the Vionsys backend API. Used by server components and the /api/cms
 * route handlers; the browser never talks to the backend directly. Sends the signed-in user's
 * access token from the session cookie.
 */

export interface ApiMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiFieldError {
  location?: string;
  field?: string;
  message: string;
}

export class BackendError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly errors: ApiFieldError[] = []
  ) {
    super(message);
    this.name = 'BackendError';
  }
}

interface FetchOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  form?: FormData;
}

export async function backendFetch<T>(path: string, options: FetchOptions = {}): Promise<{ data: T; meta?: ApiMeta }> {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(`${env.BACKEND_API_URL}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.form ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new BackendError(503, `The CMS API is unreachable at ${env.BACKEND_API_URL}. Is it running?`);
  }

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new BackendError(res.status, json?.message || `The CMS API answered ${res.status}.`, json?.errors ?? []);
  }
  return { data: json.data as T, meta: json.meta };
}

/** Every item of a paginated list endpoint (the API's page size is at most 100). */
export async function backendFetchAll<T>(path: string): Promise<T[]> {
  const separator = path.includes('?') ? '&' : '?';
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const { data, meta } = await backendFetch<T[]>(`${path}${separator}limit=100&page=${page}`);
    items.push(...data);
    if (!meta || page >= meta.totalPages) return items;
  }
}
