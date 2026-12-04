import { backendFetch, type ApiMeta } from './client';

/**
 * CMS audit trail from the backend API (GET /activity-logs), newest first.
 * The backend writes an entry when a blog post, case study, category or tag is created, updated
 * or deleted (see ACTIVITY_ACTIONS in the backend's constants/content.js).
 */

export type ActivityAction =
  | 'BLOG_CREATE'
  | 'BLOG_UPDATE'
  | 'BLOG_DELETE'
  | 'CASE_STUDY_CREATE'
  | 'CASE_STUDY_UPDATE'
  | 'CASE_STUDY_DELETE'
  | 'CATEGORY_CREATE'
  | 'CATEGORY_DELETE'
  | 'TAG_CREATE'
  | 'TAG_DELETE';

export interface ApiActivityLog {
  id: string;
  action: ActivityAction;
  /** Human-readable, e.g. `Updated blog post: "Title" (64f…)` or `Created tag: "React"`. */
  details: string;
  createdAt: string;
  user: { id: string; name: string };
}

export interface ListActivityLogsOptions {
  page?: number;
  /** 1–100; the backend defaults to 15. */
  limit?: number;
  action?: ActivityAction;
  userId?: string;
}

export async function listActivityLogs(
  options: ListActivityLogsOptions = {}
): Promise<{ items: ApiActivityLog[]; meta?: ApiMeta }> {
  const params = new URLSearchParams();
  if (options.page) params.set('page', String(options.page));
  if (options.limit) params.set('limit', String(options.limit));
  if (options.action) params.set('action', options.action);
  if (options.userId) params.set('userId', options.userId);
  const query = params.toString();

  const { data, meta } = await backendFetch<ApiActivityLog[]>(`/activity-logs${query ? `?${query}` : ''}`);
  return { items: data, meta };
}

type Verb = 'created' | 'edited' | 'deleted';
export type ActivityTarget = 'blog' | 'case-study' | 'category' | 'tag';

const ACTIONS: Record<ActivityAction, { verb: Verb; target: ActivityTarget }> = {
  BLOG_CREATE: { verb: 'created', target: 'blog' },
  BLOG_UPDATE: { verb: 'edited', target: 'blog' },
  BLOG_DELETE: { verb: 'deleted', target: 'blog' },
  CASE_STUDY_CREATE: { verb: 'created', target: 'case-study' },
  CASE_STUDY_UPDATE: { verb: 'edited', target: 'case-study' },
  CASE_STUDY_DELETE: { verb: 'deleted', target: 'case-study' },
  CATEGORY_CREATE: { verb: 'created', target: 'category' },
  CATEGORY_DELETE: { verb: 'deleted', target: 'category' },
  TAG_CREATE: { verb: 'created', target: 'tag' },
  TAG_DELETE: { verb: 'deleted', target: 'tag' },
};

export interface ParsedActivity {
  verb: Verb | null;
  target: ActivityTarget | null;
  /** Title or name quoted in `details`, when there is one. */
  title: string | null;
  /** Id of the blog post or case study, from the trailing `(id)` in `details`. */
  entityId: string | null;
}

/**
 * The API returns `details` as prose; the title and the item's id are read back out of it.
 * Unknown actions (a newer backend) still render, from `details` alone.
 */
export function parseActivity(log: ApiActivityLog): ParsedActivity {
  const known = ACTIONS[log.action] ?? null;
  const title = log.details.match(/"(.*)"/)?.[1]?.trim() || null;
  const entityId = log.details.match(/\(([^()\s]+)\)\s*$/)?.[1] ?? null;
  return { verb: known?.verb ?? null, target: known?.target ?? null, title, entityId };
}
