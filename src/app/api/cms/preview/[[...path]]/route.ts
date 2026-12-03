import { notAvailable } from '../../../../../lib/backend/route';

/**
 * Previewing a draft on vionsys.com needs preview tokens from the API, which it does not issue yet.
 * The CMS's own preview pages (/blogs/:id/preview) work.
 */
const answer = () => notAvailable('Draft previews on vionsys.com');

export { answer as GET, answer as POST };

export const dynamic = 'force-dynamic';
