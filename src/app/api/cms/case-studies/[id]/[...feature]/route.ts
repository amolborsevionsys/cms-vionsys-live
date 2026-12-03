import { notAvailable } from '../../../../../../lib/backend/route';

/** Case-study AI assistant ("ask"), document import and source files: no API endpoints yet. */
const answer = () => notAvailable('The AI assistant, document import and source files');

export { answer as GET, answer as POST, answer as PUT, answer as DELETE };

export const dynamic = 'force-dynamic';
