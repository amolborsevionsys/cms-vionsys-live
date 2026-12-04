import { NextRequest } from 'next/server';
import { attachSession, clearSession } from '@/features/auth/auth-options';
import { ApiResponse } from '@/lib/api-response';
import { REFRESH_COOKIE } from '@/lib/backend/session';
import { isDefinitiveRefusal, refreshSession } from '@/lib/backend/refresh-queue';

/**
 * Renews the session from the refresh-token cookie. Called by the browser's request queue
 * (lib/client/api-queue.ts) when an API call was refused with 401; the refused calls are replayed after.
 *  - 200: renewed, new cookies set.
 *  - 401: the backend refused the token (expired, revoked): cookies cleared, the user must sign in again.
 *  - 503: the backend could not be reached: cookies kept, try again.
 */
export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return ApiResponse.error('UNAUTHORIZED', 'Your session has ended. Sign in again.', null, 401);

  const result = await refreshSession(refreshToken);
  if (result.ok) return attachSession(ApiResponse.success({ renewed: true }), result.answer.user, result.answer.tokens);
  if (isDefinitiveRefusal(result.status)) {
    return clearSession(ApiResponse.error('UNAUTHORIZED', 'Your session has ended. Sign in again.', null, 401));
  }
  return ApiResponse.error('SESSION_RENEWAL_FAILED', result.message, null, 503);
}

export const dynamic = 'force-dynamic';
