import { NextRequest } from 'next/server';
import { clearSession } from '../../../../../features/auth/auth-options';
import { ApiResponse } from '../../../../../lib/api-response';
import { env } from '../../../../../lib/env';
import { REFRESH_COOKIE } from '../../../../../lib/backend/session';

/** Revokes the refresh token in the backend, then clears the session cookies whatever the backend says. */
export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (refreshToken) {
    await fetch(`${env.BACKEND_API_URL}/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
      signal: AbortSignal.timeout(10000),
    }).catch(() => {
      // Unreachable backend: the token expires on its own; signing out locally still succeeds.
    });
  }
  return clearSession(ApiResponse.success({ message: 'Signed out successfully.' }));
}

export const dynamic = 'force-dynamic';
