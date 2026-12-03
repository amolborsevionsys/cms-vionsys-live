import { NextRequest } from 'next/server';
import { ApiResponse } from '../../../../lib/api-response';
import { listMedia } from '../../../../lib/backend/media';
import { notAvailable, routeError } from '../../../../lib/backend/route';

/** Media library listing. The API has no folders yet, so the folder list is empty. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  if (params.get('folders') === 'true') return ApiResponse.success([]);
  try {
    const page = Number(params.get('page')) || 1;
    const limit = Number(params.get('limit')) || 50;
    return ApiResponse.success(await listMedia({ page, limit }));
  } catch (error) {
    return routeError(error);
  }
}

/** Only used to create folders, which the API does not support yet. */
export async function POST() {
  return notAvailable('Media folders');
}

export const dynamic = 'force-dynamic';
