import { ApiResponse } from '../api-response';
import { BackendError, backendFetch } from '../backend/client';
import { routeError } from '../backend/route';
import { GeminiError } from './gemini';

/**
 * Shared pieces for the AI route handlers. These call Gemini themselves, so they cannot rely on the backend
 * to check the session: the proxy only checks that a session cookie exists, and a made-up cookie would
 * otherwise be enough to spend the Gemini quota.
 */

/** null when the session is real; otherwise the answer to send back. */
export async function requireSignedIn() {
  try {
    await backendFetch('/users/me');
    return null;
  } catch (error) {
    if (error instanceof BackendError && (error.status === 401 || error.status === 403)) {
      return ApiResponse.error('UNAUTHORIZED', 'Your session has ended. Sign in again.', null, 401);
    }
    return routeError(error);
  }
}

/** An error the user can act on, with the HTTP status to send. */
export class AiInputError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number
  ) {
    super(message);
  }
}

export function aiRouteError(error: unknown) {
  if (error instanceof AiInputError) return ApiResponse.error(error.code, error.message, null, error.status);
  if (error instanceof GeminiError) {
    console.error('[CMS AI]', error.message);
    if (error.status === 503 && /GEMINI_API_KEY/.test(error.message)) {
      return ApiResponse.error('AI_NOT_CONFIGURED', 'The AI is not set up on this server (GEMINI_API_KEY is missing).', null, 503);
    }
    if (error.status === 413) {
      return ApiResponse.error('AI_OUTPUT_TOO_LONG', 'The content is too long for the AI in one pass. Split it into smaller parts.', null, 422);
    }
    if ((error.status === 400 || error.status === 401 || error.status === 403) && /API key|API_KEY|UNAUTHENTICATED|PERMISSION_DENIED|SERVICE_DISABLED/i.test(error.message)) {
      return ApiResponse.error('AI_NOT_CONFIGURED', 'The Gemini API key was rejected. Check GEMINI_API_KEY on the CMS server.', null, 503);
    }
    if (error.status === 404) {
      return ApiResponse.error('AI_NOT_CONFIGURED', 'The AI model was not found. Check GEMINI_MODEL on the CMS server.', null, 503);
    }
    if (error.status === 429) {
      return ApiResponse.error('AI_BUSY', 'The AI is busy (rate limit reached). Wait a minute and try again.', null, 429);
    }
    return ApiResponse.error('AI_UNAVAILABLE', 'The AI did not respond, even after retrying. Try again in a moment.', null, 502);
  }
  return routeError(error);
}

/** The AI answered, but not in the expected shape (blocked, cut off or malformed). */
export const badAiOutput = () =>
  ApiResponse.error('AI_BAD_OUTPUT', 'The AI returned content in an unexpected format. Try again.', null, 502);
