import { aiFeatureRoute } from '@/features/ai/feature-route';

/** Case-study AI tab: document import (Gemini), source list and Ask AI. */
const handle = aiFeatureRoute('case-study');

export { handle as GET, handle as POST, handle as PUT, handle as DELETE };

export const dynamic = 'force-dynamic';
// Reading a long document can take over a minute, with one retry.
export const maxDuration = 300;
