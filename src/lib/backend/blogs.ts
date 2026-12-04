import { BackendError, backendFetch, backendFetchAll } from './client';
import { categoryName } from './categories';

/**
 * Blog posts from the backend API (/blogs), mapped to the shapes the CMS UI was built on.
 * The editor, list and preview components are unchanged; only this layer knows the API's format.
 */

type BlogStatus = 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'ARCHIVED';

interface ApiAuthor {
  id?: string;
  name?: string;
  role?: string;
}

export interface ApiBlog {
  id: string;
  title: string;
  slug: string;
  contentJson: Record<string, unknown>;
  contentHtml: string;
  contentText?: string;
  excerpt: string;
  featuredImage: string | null;
  featuredImageAlt: string | null;
  categoryId: string | null;
  tags: string[];
  isFeatured: boolean;
  status: BlogStatus;
  publishedAt: string | null;
  scheduledAt: string | null;
  author: ApiAuthor | string | null;
  guestAuthor: string | null;
  internalNote: string | null;
  serviceIds: string[];
  caseStudyIds: string[];
  contentBriefUrl: string | null;
  seo?: {
    title?: string;
    description?: string;
    focusKeyword?: string;
    secondaryKeywords?: string[];
    index?: boolean;
    follow?: boolean;
    twitterCardType?: string;
  };
  aeoGeo?: { directAnswerPrompt?: string; snippetCandidate?: string; keyTakeaways?: string[]; allowAiCrawler?: boolean };
  schemaSettings?: { type?: string };
  createdAt: string;
  updatedAt: string;
}

/**
 * Editor fields the API does not store yet. They are dropped on save; listed here so the gap is
 * visible in one place (see the backend gap list in the CMS README).
 */
export const UNSUPPORTED_BLOG_FIELDS = [
  'seo.canonicalUrl',
  'seo.ogTitle',
  'seo.ogDescription',
  'seo.ogImage',
  'aeoGeo.peopleAlsoAsk',
  'aeoGeo.semanticSummary',
  'aeoGeo.statsSources',
  'aeoGeo.authorCredibility',
  'aeoGeo.reviewedBy',
  'schema.customSchemaJson',
] as const;

const authorName = (author: ApiBlog['author']) => (author && typeof author === 'object' ? author.name ?? null : null);

/* ---------------- Reads ---------------- */

export async function listBlogs(): Promise<ApiBlog[]> {
  return backendFetchAll<ApiBlog>('/blogs');
}

export async function getBlog(id: string): Promise<ApiBlog> {
  return (await backendFetch<ApiBlog>(`/blogs/${encodeURIComponent(id)}`)).data;
}

/**
 * One row of GET /blogs/summary: the list page's fields without the post content, so the list loads
 * fast. `slug`, `publishedAt` and `author` are not in the summary yet; the list uses them when present.
 */
export interface ApiBlogSummary {
  id: string;
  title: string;
  status: BlogStatus;
  /** Category name (null when the post has none). */
  category: string | null;
  lastUpdated: string;
  slug?: string;
  publishedAt?: string | null;
  author?: ApiAuthor | string | null;
}

export async function listBlogSummaries(): Promise<ApiBlogSummary[]> {
  return backendFetchAll<ApiBlogSummary>('/blogs/summary');
}

/** Rows for BlogListTable, from /blogs/summary. */
export async function listBlogRows() {
  try {
    return (await listBlogSummaries()).map(summaryToListItem);
  } catch (error) {
    // A backend without /blogs/summary reads "summary" as a post id. Remove once it is deployed everywhere.
    if (error instanceof BackendError && (error.status === 400 || error.status === 404)) {
      return (await listBlogs()).map(toListItem);
    }
    throw error;
  }
}

function summaryToListItem(summary: ApiBlogSummary) {
  const author = authorName(summary.author ?? null);
  return {
    id: summary.id,
    title: summary.title,
    slug: summary.slug ?? null,
    status: summary.status,
    publishedAt: summary.publishedAt ?? null,
    updatedAt: summary.lastUpdated,
    category: summary.category ? { name: summary.category } : null,
    author: author ? { name: author } : null,
  };
}

/** Row for BlogListTable, from a full blog post. */
export function toListItem(blog: ApiBlog) {
  const category = categoryName(blog.categoryId);
  const author = authorName(blog.author);
  return {
    id: blog.id,
    title: blog.title,
    slug: blog.slug,
    status: blog.status,
    publishedAt: blog.publishedAt,
    updatedAt: blog.updatedAt,
    category: category ? { name: category } : null,
    author: author ? { name: author } : null,
  };
}

/** `initialData` for ContentEditorShell (the old BlogMapper.toAdminJson shape). */
export function toEditorData(blog: ApiBlog) {
  return {
    ...blog,
    author: blog.author && typeof blog.author === 'object' ? { id: blog.author.id, name: blog.author.name, role: blog.author.role } : null,
    category: blog.categoryId ? { id: blog.categoryId, name: categoryName(blog.categoryId) } : null,
    seo: {
      title: blog.seo?.title ?? '',
      description: blog.seo?.description ?? '',
      focusKeyword: blog.seo?.focusKeyword ?? '',
      secondaryKeywords: blog.seo?.secondaryKeywords ?? [],
      index: blog.seo?.index !== false,
      follow: blog.seo?.follow !== false,
      twitterCardType: blog.seo?.twitterCardType ?? 'summary_large_image',
    },
    aeoGeo: {
      directAnswerPrompt: blog.aeoGeo?.directAnswerPrompt ?? '',
      snippetCandidate: blog.aeoGeo?.snippetCandidate ?? '',
      keyTakeaways: blog.aeoGeo?.keyTakeaways ?? [],
      allowAiCrawler: blog.aeoGeo?.allowAiCrawler !== false,
    },
    schema: { type: blog.schemaSettings?.type ?? 'BlogPosting', customSchemaJson: null },
    versions: [],
  };
}

/** Data for the internal preview page (the old Prisma include shape). */
export function toPreviewData(blog: ApiBlog) {
  const category = categoryName(blog.categoryId);
  return {
    ...blog,
    author: { name: authorName(blog.author) ?? 'Unknown author' },
    category: category ? { name: category } : null,
    tags: blog.tags.map((tag) => ({ id: tag, name: tag })),
    seoMeta: blog.seo ?? null,
    aeoGeoMeta: blog.aeoGeo ? { ...blog.aeoGeo, reviewedBy: null } : null,
    schemaSettings: blog.schemaSettings ?? null,
    publishedAt: blog.publishedAt ? new Date(blog.publishedAt) : null,
    updatedAt: new Date(blog.updatedAt),
  };
}

/* ---------------- Writes ---------------- */

/** What ContentEditorShell sends when it saves a blog post (extra case-study fields are ignored). */
export interface EditorSaveBody {
  title?: string;
  slug?: string;
  contentJson?: Record<string, unknown>;
  contentHtml?: string;
  excerpt?: string;
  featuredImage?: string | null;
  featuredImageAlt?: string | null;
  categoryId?: string | null;
  tags?: string[];
  isFeatured?: boolean;
  status?: BlogStatus;
  scheduledAt?: string | null;
  guestAuthor?: string | null;
  internalNote?: string | null;
  serviceIds?: string[];
  caseStudyIds?: string[];
  contentBriefUrl?: string | null;
  seo?: Partial<NonNullable<ApiBlog['seo']>>;
  aeoGeo?: Partial<NonNullable<ApiBlog['aeoGeo']>>;
  schema?: { type?: string };
}

const orNull = (value: string | null | undefined) => (value === undefined ? undefined : value?.trim() ? value : null);
const definedOnly = <T extends Record<string, unknown>>(obj: T) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;

/** The editor's save body → the API's create/update body. Fields the API does not have are left out. */
export function toApiPayload(body: EditorSaveBody) {
  const seo = body.seo ?? {};
  const aeoGeo = body.aeoGeo ?? {};
  return definedOnly({
    title: body.title,
    slug: body.slug || undefined,
    contentJson: body.contentJson,
    contentHtml: body.contentHtml,
    excerpt: body.excerpt,
    featuredImage: orNull(body.featuredImage),
    featuredImageAlt: orNull(body.featuredImageAlt),
    categoryId: orNull(body.categoryId),
    tags: body.tags,
    isFeatured: body.isFeatured,
    status: body.status,
    scheduledAt: orNull(body.scheduledAt),
    guestAuthor: orNull(body.guestAuthor),
    internalNote: orNull(body.internalNote),
    serviceIds: body.serviceIds,
    caseStudyIds: body.caseStudyIds,
    contentBriefUrl: orNull(body.contentBriefUrl),
    seo: body.seo
      ? definedOnly({
          title: seo.title,
          description: seo.description,
          focusKeyword: seo.focusKeyword,
          secondaryKeywords: seo.secondaryKeywords,
          index: seo.index,
          follow: seo.follow,
          twitterCardType: seo.twitterCardType,
        })
      : undefined,
    aeoGeo: body.aeoGeo
      ? definedOnly({
          directAnswerPrompt: aeoGeo.directAnswerPrompt,
          snippetCandidate: aeoGeo.snippetCandidate,
          keyTakeaways: aeoGeo.keyTakeaways,
          allowAiCrawler: aeoGeo.allowAiCrawler,
        })
      : undefined,
    schemaSettings: body.schema?.type ? { type: body.schema.type } : undefined,
  });
}

export async function createBlog(body: EditorSaveBody): Promise<ApiBlog> {
  return (await backendFetch<ApiBlog>('/blogs', { method: 'POST', body: toApiPayload(body) })).data;
}

export async function updateBlog(id: string, body: EditorSaveBody): Promise<ApiBlog> {
  return (await backendFetch<ApiBlog>(`/blogs/${encodeURIComponent(id)}`, { method: 'PATCH', body: toApiPayload(body) })).data;
}

export async function deleteBlog(id: string): Promise<void> {
  await backendFetch(`/blogs/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
