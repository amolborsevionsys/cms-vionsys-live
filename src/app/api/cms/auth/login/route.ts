import { NextRequest } from 'next/server';
import { attachSession } from '../../../../../features/auth/auth-options';
import { ApiResponse } from '../../../../../lib/api-response';
import { callAuth, toCmsRole } from '../../../../../lib/backend/session';

/** Signs in through the backend API and keeps its tokens in httpOnly session cookies. */
export async function POST(request: NextRequest) {
  const { email, password } = await request.json().catch(() => ({}));
  if (!email || !password) {
    return ApiResponse.error('MISSING_FIELDS', 'Email and password are required.', null, 400);
  }

  const result = await callAuth('/auth/login', { email: String(email), password: String(password) });
  if (!result.ok) {
    const message = result.status === 401 ? 'Invalid email or password.' : result.message;
    return ApiResponse.error('LOGIN_FAILED', message, null, result.status === 401 ? 401 : result.status || 400);
  }

  const { user, tokens } = result.answer;
  const response = ApiResponse.success({
    user: { id: user.id, email: user.email, name: user.name, role: toCmsRole(user.role) },
  });
  return attachSession(response, user, tokens);
}

export const dynamic = 'force-dynamic';
