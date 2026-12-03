import { ApiResponse } from '../../../../lib/api-response';
import { CATEGORY_OPTIONS } from '../../../../lib/backend/categories';
import { notAvailable } from '../../../../lib/backend/route';

/** The fixed category list (lib/backend/categories.ts) until the API has a categories endpoint. */
export async function GET() {
  return ApiResponse.success(CATEGORY_OPTIONS.map((c) => ({ ...c, slug: c.id, description: '' })));
}

export async function POST() {
  return notAvailable('Managing categories');
}

export const dynamic = 'force-dynamic';
