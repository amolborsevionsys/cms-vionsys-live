import { notAvailable } from '../../../../../lib/backend/route';

/** Categories are a fixed list until the API has a categories endpoint. */
export async function PUT() {
  return notAvailable('Managing categories');
}

export async function DELETE() {
  return notAvailable('Managing categories');
}

export const dynamic = 'force-dynamic';
