import { NextRequest } from 'next/server';
import { ApiResponse } from '../../../../../lib/api-response';
import { deleteMedia } from '../../../../../lib/backend/media';
import { notAvailable, routeError } from '../../../../../lib/backend/route';

type Context = { params: Promise<{ id: string }> };

/** Alt text and captions: the API has no update endpoint for media yet. */
export async function PUT() {
  return notAvailable('Editing media details (alt text, caption)');
}

/** Admins delete any file, editors only their own (enforced by the API). */
export async function DELETE(_request: NextRequest, { params }: Context) {
  try {
    await deleteMedia((await params).id);
    return ApiResponse.success({ message: 'Media asset deleted successfully.' });
  } catch (error) {
    return routeError(error);
  }
}

export const dynamic = 'force-dynamic';
