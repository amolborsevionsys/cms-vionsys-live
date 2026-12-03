import type { MediaAsset } from '../../types/media';
import { backendFetch } from './client';

/**
 * Media from the backend API (/media), mapped to the CMS MediaAsset shape. With the backend's public
 * media bucket configured, `url` is permanent and safe to put in published content.
 * The API has no folders, alt text, captions or tags yet; those come back empty.
 */

interface ApiMedia {
  id: string;
  key: string;
  bucket: string;
  originalName: string;
  mimeType: string;
  size: number;
  folder: string;
  url: string;
  createdAt: string;
  updatedAt: string;
}

const toAsset = (media: ApiMedia): MediaAsset => ({
  id: media.id,
  filename: media.originalName,
  filepath: media.key,
  url: media.url,
  optimizedUrl: null,
  size: media.size,
  mimeType: media.mimeType,
  width: null,
  height: null,
  alt: null,
  caption: null,
  tags: [],
  folderId: null,
  createdAt: media.createdAt,
  updatedAt: media.updatedAt,
});

export async function listMedia({ page = 1, limit = 50 } = {}) {
  const { data, meta } = await backendFetch<ApiMedia[]>(`/media?page=${page}&limit=${Math.min(limit, 100)}`);
  return { assets: data.map(toAsset), total: meta?.total ?? data.length, page, limit };
}

/** One file to the API (multipart field `file`); returns the stored asset. */
export async function uploadMedia(file: File, folder = 'cms'): Promise<MediaAsset> {
  const form = new FormData();
  form.append('file', file, file.name);
  form.append('folder', folder);
  return toAsset((await backendFetch<ApiMedia>('/media', { method: 'POST', form })).data);
}

export async function deleteMedia(id: string): Promise<void> {
  await backendFetch(`/media/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
