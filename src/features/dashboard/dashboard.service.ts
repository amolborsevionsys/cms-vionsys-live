import { listBlogs } from '@/lib/backend/blogs';
import { listCaseStudies } from '@/lib/backend/caseStudies';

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
}

const DRAFT_LIMIT = 6;
const PUBLISHED_LIMIT = 5;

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

/**
 * Built from the backend's blog and case-study lists. The API has no activity-log endpoint yet,
 * so the activity feed is empty.
 */
export async function getDashboardData(): Promise<DashboardData> {
  const [blogs, caseStudies] = await Promise.all([listBlogs(), listCaseStudies()]);
  const blogCount = (status: string) => blogs.filter((b) => b.status === status).length;

  const draftBlogs = blogs.filter((b) => b.status === 'DRAFT');
  const draftCaseStudies = caseStudies.filter((c) => c.status === 'DRAFT');

  const drafts: DraftItem[] = [
    ...draftBlogs.map((b) => ({
      id: b.id,
      kind: 'blog' as const,
      title: b.title,
      updatedAt: new Date(b.updatedAt),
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
    })),
    ...draftCaseStudies.map((c) => ({
      id: c.id,
      kind: 'case-study' as const,
      title: c.title,
      updatedAt: new Date(c.updatedAt),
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
    })),
  ]
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, DRAFT_LIMIT);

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
    activity: [],
  };
}
