import { getBlog, listBlogRows } from '@/lib/backend/blogs';
import { getCaseStudy, listCaseStudyRows } from '@/lib/backend/caseStudies';
import { listActivityLogs, parseActivity, type ActivityTarget, type ApiActivityLog } from '@/lib/backend/activityLogs';
import { logger } from '@/lib/logger';

export type ContentKind = 'blog' | 'case-study';

export interface DraftItem {
  id: string;
  kind: ContentKind;
  title: string;
  updatedAt: Date;
  authorName: string | null;
  /** Plain-language list of what still blocks publishing. Empty = ready. */
  missing: string[];
}

export interface PublishedItem {
  id: string;
  kind: ContentKind;
  title: string;
  slug: string;
  publishedAt: Date;
}

export interface ActivityItem {
  id: string;
  userName: string;
  verb: string;
  entity: string | null;
  title: string | null;
  /** Edit page for the item, when it still exists. */
  href: string | null;
  createdAt: Date;
  /** How many consecutive identical entries were folded into this one (autosave). */
  repeat: number;
}

export interface DashboardData {
  blogs: { published: number; drafts: number; scheduled: number; archived: number };
  caseStudies: { published: number; drafts: number };
  drafts: DraftItem[];
  draftTotal: number;
  recentlyPublished: PublishedItem[];
  activity: ActivityItem[];
  /** The activity log could not be fetched (the rest of the dashboard still loads). */
  activityUnavailable: boolean;
}

const DRAFT_LIMIT = 6;
const PUBLISHED_LIMIT = 5;
/** Entries fetched from the log; consecutive saves of one item fold into a single row. */
const ACTIVITY_FETCH_LIMIT = 50;
const ACTIVITY_LIMIT = 15;

const isBlank = (value: string | null | undefined) => !value || value.trim() === '';

/**
 * Publish readiness. Mirrors the blockers in components/cms/editor/PublishPanel.tsx
 * so the dashboard and the editor never disagree about what "ready" means.
 */
function getMissing(input: {
  kind: ContentKind;
  title: string;
  slug: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
  image?: string | null;
  imageAlt?: string | null;
  clientName?: string | null;
  resultStats?: number;
}): string[] {
  const missing: string[] = [];
  if (isBlank(input.title)) missing.push('title');
  if (isBlank(input.slug)) missing.push('URL slug');
  if (isBlank(input.seoTitle)) missing.push('meta title');
  if (isBlank(input.seoDescription)) missing.push('meta description');
  if (input.image && isBlank(input.imageAlt)) missing.push('image alt text');
  if (input.kind === 'case-study') {
    if (isBlank(input.clientName)) missing.push('client name');
    if ((input.resultStats ?? 0) < 2) missing.push('at least 2 result metrics');
  }
  return missing;
}

const authorName = (author: unknown) =>
  author && typeof author === 'object' ? ((author as { name?: string }).name ?? null) : null;

const TARGET: Record<ActivityTarget, { entity: string; editPath: string | null }> = {
  blog: { entity: 'blog post', editPath: '/blogs' },
  'case-study': { entity: 'case study', editPath: '/case-studies' },
  category: { entity: 'category', editPath: null },
  tag: { entity: 'tag', editPath: null },
};

/**
 * Log entries → feed rows. Links go to the edit page only while the item still exists, and runs of
 * the same person saving the same item (autosave) fold into one row with a count.
 */
function toActivityItems(logs: ApiActivityLog[], existingIds: Set<string>): ActivityItem[] {
  const items: ActivityItem[] = [];
  let lastKey: string | null = null;

  for (const log of logs) {
    const parsed = parseActivity(log);
    const key = `${log.user.id}|${log.action}|${parsed.entityId ?? parsed.title ?? log.details}`;
    if (key === lastKey) {
      items[items.length - 1].repeat += 1;
      continue;
    }
    lastKey = key;

    const target = parsed.target ? TARGET[parsed.target] : null;
    const href =
      target?.editPath && parsed.entityId && parsed.verb !== 'deleted' && existingIds.has(parsed.entityId)
        ? `${target.editPath}/${parsed.entityId}/edit`
        : null;
    // An action this CMS does not know yet: show the backend's own wording.
    const fallbackVerb = log.details ? log.details.charAt(0).toLowerCase() + log.details.slice(1) : 'made a change';

    items.push({
      id: log.id,
      userName: log.user.name || 'Someone',
      verb: parsed.verb ?? fallbackVerb,
      entity: parsed.verb ? (target?.entity ?? null) : null,
      title: parsed.verb ? parsed.title : null,
      href,
      createdAt: new Date(log.createdAt),
      repeat: 1,
    });
  }

  return items.slice(0, ACTIVITY_LIMIT);
}

async function fetchActivity(): Promise<ApiActivityLog[] | null> {
  try {
    return (await listActivityLogs({ page: 1, limit: ACTIVITY_FETCH_LIMIT })).items;
  } catch (error) {
    logger.warn('Dashboard: activity log could not be loaded', error);
    return null;
  }
}

interface DraftRef {
  id: string;
  kind: ContentKind;
  title: string;
  updatedAt: Date;
}

/**
 * The summary lists leave out SEO, images, client and author, which the readiness check needs, so they
 * are fetched for the few drafts the dashboard shows (in parallel, one small request each).
 */
async function loadDraft(draft: DraftRef): Promise<DraftItem> {
  try {
    if (draft.kind === 'blog') {
      const b = await getBlog(draft.id);
      return {
        ...draft,
        authorName: authorName(b.author),
        missing: getMissing({
          kind: 'blog',
          title: b.title,
          slug: b.slug,
          seoTitle: b.seo?.title,
          seoDescription: b.seo?.description,
          image: b.featuredImage,
          imageAlt: b.featuredImageAlt,
        }),
      };
    }
    const c = await getCaseStudy(draft.id);
    return {
      ...draft,
      authorName: authorName(c.author),
      missing: getMissing({
        kind: 'case-study',
        title: c.title,
        slug: c.slug,
        seoTitle: c.seo?.title,
        seoDescription: c.seo?.description,
        image: c.heroImage,
        imageAlt: c.heroImageAlt,
        clientName: c.clientName,
        resultStats: c.resultStats?.length ?? 0,
      }),
    };
  } catch (error) {
    logger.warn(`Dashboard: details of ${draft.kind} ${draft.id} could not be loaded`, error);
    return { ...draft, authorName: null, missing: ['details (could not be loaded)'] };
  }
}

/**
 * Built from the backend's blog and case-study summaries (no content, so they load fast), the full
 * details of the drafts shown, and the activity log.
 */
export async function getDashboardData(): Promise<DashboardData> {
  const [blogs, caseStudies, activityLogs] = await Promise.all([listBlogRows(), listCaseStudyRows(), fetchActivity()]);
  const blogCount = (status: string) => blogs.filter((b) => b.status === status).length;

  const draftBlogs = blogs.filter((b) => b.status === 'DRAFT');
  const draftCaseStudies = caseStudies.filter((c) => c.status === 'DRAFT');

  const latestDrafts: DraftRef[] = [
    ...draftBlogs.map((b) => ({ id: b.id, kind: 'blog' as const, title: b.title, updatedAt: new Date(b.updatedAt) })),
    ...draftCaseStudies.map((c) => ({ id: c.id, kind: 'case-study' as const, title: c.title, updatedAt: new Date(c.updatedAt) })),
  ]
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, DRAFT_LIMIT);
  const drafts = await Promise.all(latestDrafts.map(loadDraft));

  const recentlyPublished: PublishedItem[] = [
    ...blogs
      .filter((b) => b.status === 'PUBLISHED')
      .map((b) => ({ id: b.id, kind: 'blog' as const, title: b.title, slug: b.slug, publishedAt: new Date(b.publishedAt ?? b.updatedAt) })),
    ...caseStudies
      .filter((c) => c.status === 'PUBLISHED')
      .map((c) => ({ id: c.id, kind: 'case-study' as const, title: c.title, slug: c.slug, publishedAt: new Date(c.publishedAt ?? c.updatedAt) })),
  ]
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime())
    .slice(0, PUBLISHED_LIMIT);

  return {
    blogs: {
      published: blogCount('PUBLISHED'),
      drafts: draftBlogs.length,
      scheduled: blogCount('SCHEDULED'),
      archived: blogCount('ARCHIVED'),
    },
    caseStudies: {
      published: caseStudies.filter((c) => c.status === 'PUBLISHED').length,
      drafts: draftCaseStudies.length,
    },
    drafts,
    draftTotal: draftBlogs.length + draftCaseStudies.length,
    recentlyPublished,
    activity: activityLogs
      ? toActivityItems(activityLogs, new Set([...blogs.map((b) => b.id), ...caseStudies.map((c) => c.id)]))
      : [],
    activityUnavailable: activityLogs === null,
  };
}
