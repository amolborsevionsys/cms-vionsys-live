import { BackendError, backendFetch, backendFetchAll } from './client';
import { resolveCanvas } from '../../features/case-studies/layout/canvas';

/**
 * Case studies from the backend API (/case-studies), mapped to the shapes the CMS UI was built on
 * (ContentEditorShell, CaseStudyListTable, the preview page).
 */

type CaseStudyStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

interface ApiSubItem {
  _id?: string;
  id?: string;
}

interface ApiResultStat extends ApiSubItem {
  value: string;
  label: string;
  description?: string;
}

interface ApiProcessStep extends ApiSubItem {
  title: string;
  description?: string;
  icon?: string | null;
  position?: number;
}

interface ApiFaq extends ApiSubItem {
  question: string;
  answer: string;
}

interface ApiSeo {
  title?: string;
  description?: string;
  canonicalUrl?: string | null;
  ogTitle?: string;
  focusKeyword?: string;
  secondaryKeywords?: string[];
  index?: boolean;
  follow?: boolean;
  twitterCardType?: string;
}

interface ApiAeoGeo {
  semanticSummary?: string;
  authorCredibility?: string;
  reviewedBy?: string;
  directAnswerPrompt?: string;
  snippetCandidate?: string;
  keyTakeaways?: string[];
  allowAiCrawler?: boolean;
}

export interface ApiCaseStudy {
  id: string;
  title: string;
  slug: string;
  clientName: string;
  clientLogo: string | null;
  industry: string;
  engagementType: string;
  publishedAt: string | null;
  status: CaseStudyStatus;
  approvalStatus: string | null;
  heroImage: string | null;
  heroImageAlt: string | null;
  excerpt: string;
  isFeatured: boolean;
  showMetricsOnTop: boolean;
  serviceIds: string[];
  blogPostIds: string[];
  internalNote: string | null;
  challengeJson: Record<string, unknown> | null;
  challengeHtml: string;
  approachJson: Record<string, unknown> | null;
  approachHtml: string;
  testimonialQuote: string | null;
  testimonialName: string | null;
  testimonialDesignation: string | null;
  testimonialCompany: string | null;
  testimonialImage: string | null;
  ctaHeading: string | null;
  ctaBody: string | null;
  ctaButtonLabel: string | null;
  ctaButtonUrl: string | null;
  author: { id?: string; name?: string; role?: string } | string | null;
  resultStats: ApiResultStat[];
  processSteps: ApiProcessStep[];
  mediaGallery: unknown[];
  faqs: ApiFaq[];
  seo?: ApiSeo;
  aeoGeo?: ApiAeoGeo;
  schemaSettings?: { type?: string; customSchemaJson?: Record<string, unknown> | null };
  /** Page canvas (features/case-studies/layout/canvas.ts); null or missing on older case studies. */
  layout?: unknown;
  templateId?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Editor fields the API does not store yet; dropped on save (see docs/ENVIRONMENT.md). */
export const UNSUPPORTED_CASE_STUDY_FIELDS = [
  'seo.ogDescription',
  'seo.ogImage',
  'aeoGeo.peopleAlsoAsk',
  'aeoGeo.statsSources',
] as const;

/** Sub-documents arrive with Mongo's `_id`; the UI keys list items by `id`. */
const withIds = <T extends ApiSubItem>(items: T[] | undefined, prefix: string) =>
  (items ?? []).map((item, index) => ({ ...item, id: item.id ?? item._id ?? `${prefix}-${index}` }));

const authorOf = (author: ApiCaseStudy['author']) =>
  author && typeof author === 'object' ? { id: author.id, name: author.name, role: author.role } : null;

/* ---------------- Reads ---------------- */

export async function listCaseStudies(): Promise<ApiCaseStudy[]> {
  return backendFetchAll<ApiCaseStudy>('/case-studies');
}

export async function getCaseStudy(id: string): Promise<ApiCaseStudy> {
  return (await backendFetch<ApiCaseStudy>(`/case-studies/${encodeURIComponent(id)}`)).data;
}

/**
 * One row of GET /case-studies/summary: the list page's fields without the content, so the list loads
 * fast. `industry`, `publishedAt` and `metricCount` are not in the summary yet; the list uses them when
 * present.
 */
export interface ApiCaseStudySummary {
  id: string;
  title: string;
  status: CaseStudyStatus;
  client: string;
  lastUpdated: string;
  slug: string;
  industry?: string;
  publishedAt?: string | null;
  metricCount?: number;
}

export async function listCaseStudySummaries(): Promise<ApiCaseStudySummary[]> {
  return backendFetchAll<ApiCaseStudySummary>('/case-studies/summary');
}

/** Rows for CaseStudyListTable, from /case-studies/summary. */
export async function listCaseStudyRows() {
  try {
    return (await listCaseStudySummaries()).map(summaryToListItem);
  } catch (error) {
    // A backend without /case-studies/summary reads "summary" as an id. Remove once it is deployed everywhere.
    if (error instanceof BackendError && (error.status === 400 || error.status === 404)) {
      return (await listCaseStudies()).map(toListItem);
    }
    throw error;
  }
}

function summaryToListItem(summary: ApiCaseStudySummary) {
  return {
    id: summary.id,
    title: summary.title,
    slug: summary.slug,
    clientName: summary.client,
    industry: summary.industry ?? null,
    status: summary.status,
    publishedAt: summary.publishedAt ?? null,
    updatedAt: summary.lastUpdated,
    metricCount: summary.metricCount ?? null,
  };
}

/** Row for CaseStudyListTable, from a full case study. */
export function toListItem(cs: ApiCaseStudy) {
  return {
    id: cs.id,
    title: cs.title,
    slug: cs.slug,
    clientName: cs.clientName,
    industry: cs.industry,
    status: cs.status,
    publishedAt: cs.publishedAt,
    updatedAt: cs.updatedAt,
    metricCount: cs.resultStats?.length ?? 0,
  };
}

/** `initialData` for ContentEditorShell (the old CaseStudyMapper.toAdminJson shape). */
export function toEditorData(cs: ApiCaseStudy) {
  return {
    ...cs,
    author: authorOf(cs.author),
    resultStats: withIds(cs.resultStats, 'stat'),
    processSteps: withIds(cs.processSteps, 'step').sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
    faqs: withIds(cs.faqs, 'faq'),
    mediaGallery: cs.mediaGallery ?? [],
    // Canvas layout (version 2); older rows layouts and case studies without one are converted by the editor.
    templateId: cs.templateId ?? 'classic',
    layout: cs.layout ?? null,
    seo: {
      title: cs.seo?.title ?? '',
      description: cs.seo?.description ?? '',
      focusKeyword: cs.seo?.focusKeyword ?? '',
      secondaryKeywords: cs.seo?.secondaryKeywords ?? [],
      canonicalUrl: cs.seo?.canonicalUrl ?? '',
      index: cs.seo?.index !== false,
      follow: cs.seo?.follow !== false,
      ogTitle: cs.seo?.ogTitle ?? '',
      twitterCardType: cs.seo?.twitterCardType ?? 'summary_large_image',
    },
    aeoGeo: {
      directAnswerPrompt: cs.aeoGeo?.directAnswerPrompt ?? '',
      snippetCandidate: cs.aeoGeo?.snippetCandidate ?? '',
      semanticSummary: cs.aeoGeo?.semanticSummary ?? '',
      keyTakeaways: cs.aeoGeo?.keyTakeaways ?? [],
      authorCredibility: cs.aeoGeo?.authorCredibility ?? '',
      reviewedBy: cs.aeoGeo?.reviewedBy ?? '',
      allowAiCrawler: cs.aeoGeo?.allowAiCrawler !== false,
    },
    schema: {
      type: cs.schemaSettings?.type ?? 'CaseStudy/WebPage',
      customSchemaJson: cs.schemaSettings?.customSchemaJson ?? null,
    },
    versions: [],
  };
}

interface GalleryItem {
  imagePath: string;
  caption?: string | null;
  alt?: string | null;
}

/** Gallery entries are stored as free-form objects; keep the ones the renderer can show. */
const toGallery = (items: unknown[] | undefined): GalleryItem[] =>
  (items ?? []).filter(
    (item): item is GalleryItem =>
      typeof item === 'object' && item !== null && typeof (item as GalleryItem).imagePath === 'string'
  );

/** Data for the internal preview page (the old Prisma include shape). */
export function toPreviewData(cs: ApiCaseStudy) {
  return {
    ...cs,
    resultStats: withIds(cs.resultStats, 'stat'),
    processSteps: withIds(cs.processSteps, 'step')
      .map((step) => ({ ...step, description: step.description ?? '' }))
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
    faqs: withIds(cs.faqs, 'faq'),
    mediaGallery: toGallery(cs.mediaGallery),
    seoMeta: cs.seo ?? null,
    aeoGeoMeta: cs.aeoGeo ?? null,
    schemaSettings: cs.schemaSettings ?? null,
  };
}

/* ---------------- Writes ---------------- */

/** What ContentEditorShell sends when it saves a case study (blog-only fields are ignored). */
export interface CaseStudySaveBody {
  title?: string;
  slug?: string;
  status?: string;
  clientName?: string;
  clientLogo?: string | null;
  industry?: string;
  engagementType?: string;
  excerpt?: string;
  isFeatured?: boolean;
  showMetricsOnTop?: boolean;
  serviceIds?: string[];
  blogPostIds?: string[];
  internalNote?: string | null;
  heroImage?: string | null;
  heroImageAlt?: string | null;
  challengeHtml?: string;
  challengeJson?: Record<string, unknown> | null;
  approachHtml?: string;
  approachJson?: Record<string, unknown> | null;
  testimonialQuote?: string | null;
  testimonialName?: string | null;
  testimonialDesignation?: string | null;
  testimonialCompany?: string | null;
  testimonialImage?: string | null;
  ctaHeading?: string | null;
  ctaBody?: string | null;
  ctaButtonLabel?: string | null;
  ctaButtonUrl?: string | null;
  resultStats?: { value?: string; label?: string; description?: string | null }[];
  processSteps?: { title?: string; description?: string | null; icon?: string | null; position?: number }[];
  mediaGallery?: unknown[];
  faqs?: { question?: string; answer?: string }[];
  seo?: ApiSeo;
  aeoGeo?: ApiAeoGeo;
  schema?: { type?: string; customSchemaJson?: Record<string, unknown> | null };
  /** Page canvas (features/case-studies/layout/canvas.ts). */
  layout?: unknown;
  templateId?: string;
}

const orNull = (value: string | null | undefined) => (value === undefined ? undefined : value?.trim() ? value : null);
const definedOnly = <T extends Record<string, unknown>>(obj: T) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;

/** The editor's save body → the API's create/update body. Fields the API does not have are left out. */
export function toApiPayload(body: CaseStudySaveBody) {
  const seo = body.seo;
  const aeoGeo = body.aeoGeo;
  return definedOnly({
    title: body.title,
    slug: body.slug || undefined,
    status: body.status,
    clientName: body.clientName,
    clientLogo: orNull(body.clientLogo),
    industry: body.industry,
    engagementType: body.engagementType,
    excerpt: body.excerpt,
    isFeatured: body.isFeatured,
    showMetricsOnTop: body.showMetricsOnTop,
    serviceIds: body.serviceIds,
    blogPostIds: body.blogPostIds,
    internalNote: orNull(body.internalNote),
    heroImage: orNull(body.heroImage),
    heroImageAlt: orNull(body.heroImageAlt),
    challengeHtml: body.challengeHtml,
    challengeJson: body.challengeJson,
    approachHtml: body.approachHtml,
    approachJson: body.approachJson,
    testimonialQuote: orNull(body.testimonialQuote),
    testimonialName: orNull(body.testimonialName),
    testimonialDesignation: orNull(body.testimonialDesignation),
    testimonialCompany: orNull(body.testimonialCompany),
    testimonialImage: orNull(body.testimonialImage),
    ctaHeading: orNull(body.ctaHeading),
    ctaBody: orNull(body.ctaBody),
    ctaButtonLabel: orNull(body.ctaButtonLabel),
    ctaButtonUrl: orNull(body.ctaButtonUrl),
    resultStats: body.resultStats?.map((s) => ({ value: s.value, label: s.label, description: s.description ?? '' })),
    processSteps: body.processSteps?.map((s, index) => ({
      title: s.title,
      description: s.description ?? '',
      icon: s.icon ?? null,
      position: s.position ?? index,
    })),
    mediaGallery: body.mediaGallery,
    faqs: body.faqs?.map((f) => ({ question: f.question, answer: f.answer })),
    // Validated on the way in, so the API only ever stores a clean canvas.
    layout: body.layout === undefined ? undefined : body.layout === null ? null : resolveCanvas(body.layout),
    templateId: body.templateId,
    seo: seo
      ? definedOnly({
          title: seo.title,
          description: seo.description,
          canonicalUrl: orNull(seo.canonicalUrl),
          ogTitle: seo.ogTitle,
          focusKeyword: seo.focusKeyword,
          secondaryKeywords: seo.secondaryKeywords,
          index: seo.index,
          follow: seo.follow,
          twitterCardType: seo.twitterCardType,
        })
      : undefined,
    aeoGeo: aeoGeo
      ? definedOnly({
          semanticSummary: aeoGeo.semanticSummary,
          authorCredibility: aeoGeo.authorCredibility,
          reviewedBy: aeoGeo.reviewedBy,
          directAnswerPrompt: aeoGeo.directAnswerPrompt,
          snippetCandidate: aeoGeo.snippetCandidate,
          keyTakeaways: aeoGeo.keyTakeaways,
          allowAiCrawler: aeoGeo.allowAiCrawler,
        })
      : undefined,
    schemaSettings: body.schema?.type
      ? { type: body.schema.type, customSchemaJson: body.schema.customSchemaJson ?? null }
      : undefined,
  });
}

export async function createCaseStudy(body: CaseStudySaveBody): Promise<ApiCaseStudy> {
  return (await backendFetch<ApiCaseStudy>('/case-studies', { method: 'POST', body: toApiPayload(body) })).data;
}

export async function updateCaseStudy(id: string, body: CaseStudySaveBody): Promise<ApiCaseStudy> {
  return (
    await backendFetch<ApiCaseStudy>(`/case-studies/${encodeURIComponent(id)}`, { method: 'PATCH', body: toApiPayload(body) })
  ).data;
}

export async function deleteCaseStudy(id: string): Promise<void> {
  await backendFetch(`/case-studies/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
