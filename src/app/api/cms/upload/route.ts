import { NextRequest } from 'next/server';
import { ApiResponse } from '../../../../lib/api-response';
import { uploadMedia } from '../../../../lib/backend/media';
import { routeError } from '../../../../lib/backend/route';

/**
 * Uploads from the media library and the rich-text editor (form fields `files` or `file`).
 * Each file goes to the backend API, which stores it in S3 and answers with its permanent URL.
 */
export async function POST(request: NextRequest) {
  try {
    const form = await request.formData();
    const files = [...form.getAll('files'), ...form.getAll('file')].filter((f): f is File => f instanceof File);
    if (files.length === 0) {
      return ApiResponse.error('NO_FILES', 'No files were uploaded.', null, 400);
    }

    const assets = [];
    for (const file of files) assets.push(await uploadMedia(file));
    return ApiResponse.success({ message: `${assets.length} file(s) uploaded successfully.`, assets, url: assets[0]?.url });
  } catch (error) {
    return routeError(error);
  }
}

export const dynamic = 'force-dynamic';
