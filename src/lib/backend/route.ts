import { ApiResponse } from '../api-response';
import { BackendError } from './client';

/**
 * Helpers for the /api/cms route handlers, which pass browser requests on to the backend API and
 * answer in the CMS's own { success, data, error } format that the UI components read.
 */

const CODE_BY_STATUS: Record<number, string> = {
  400: 'VALIDATION_ERROR',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  429: 'RATE_LIMITED',
  503: 'API_UNAVAILABLE',
};

/** Turns any error into the CMS error answer. Field errors are spelled out, because the editor shows only the message. */
export function routeError(error: unknown) {
  if (error instanceof BackendError) {
    const details = error.errors.map((e) => `${e.field ? `${e.field}: ` : ''}${e.message}`);
    const message = details.length ? `${error.message}: ${details.join('; ')}` : error.message;
    return ApiResponse.error(CODE_BY_STATUS[error.status] ?? 'API_ERROR', message, error.errors, error.status || 500);
  }
  console.error('[CMS API route]', error);
  return ApiResponse.serverError('Something went wrong. Try again in a moment.');
}

/** For CMS features whose backend endpoint does not exist yet. */
export function notAvailable(feature: string) {
  return ApiResponse.error(
    'NOT_AVAILABLE',
    `Not available yet: the CMS API has no endpoint for ${feature.charAt(0).toLowerCase()}${feature.slice(1)}.`,
    null,
    501
  );
}
