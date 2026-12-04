import type { NextRequest } from 'next/server';
import { ApiResponse } from '@/lib/api-response';
import { notAvailable } from '@/lib/backend/route';
import { AiInputError, aiRouteError, requireSignedIn } from '@/lib/ai/route';
import { MAX_IMPORT_BYTES, importBlogDocument, importCaseStudyDocument } from './import-document';

type Context = { params: Promise<{ id: string; feature: string[] }> };

/**
 * /api/cms/{blogs|case-studies}/[id]/{import|sources|ask}: the left-hand AI tab.
 *  - import: POST multipart { file } → the document's content for review (Gemini, with retries).
 *  - sources: the CMS keeps no documents (nowhere to store them yet), so the list is always empty.
 *  - ask: answered from stored documents, so not available until the backend can keep them.
 */
export function aiFeatureRoute(kind: 'blog' | 'case-study') {
  return async function handle(request: NextRequest, { params }: Context) {
    const { feature } = await params;
    const [name, sub] = feature;

    if (name === 'sources' && !sub && request.method === 'GET') return ApiResponse.success([]);
    if (name === 'sources' && sub && request.method === 'DELETE') return ApiResponse.success(null);
    if (name === 'ask') return notAvailable('Ask AI, which needs the uploaded documents to be stored');
    if (name !== 'import' || sub || request.method !== 'POST') return ApiResponse.notFound();

    const denied = await requireSignedIn();
    if (denied) return denied;
    try {
      const form = await request.formData().catch(() => null);
      const file = form?.get('file');
      if (!(file instanceof File)) throw new AiInputError('Choose a PDF or Word (.docx) file to import.', 'NO_FILE', 400);
      if (file.size > MAX_IMPORT_BYTES) {
        throw new AiInputError('The file is larger than 4 MB. Compress it or split it into smaller files.', 'FILE_TOO_LARGE', 413);
      }
      const fileName = (file.name || 'document').slice(0, 200);
      const buffer = Buffer.from(await file.arrayBuffer());
      const result = kind === 'blog' ? await importBlogDocument(fileName, buffer) : await importCaseStudyDocument(fileName, buffer);
      return ApiResponse.success(result);
    } catch (error) {
      return aiRouteError(error);
    }
  };
}
