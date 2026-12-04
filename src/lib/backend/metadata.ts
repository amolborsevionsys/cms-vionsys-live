/**
 * SEO, AEO/GEO and schema settings: the same shape for blogs and case studies, in both directions.
 * The backend (cms-vionsys-new: models/blog.model.js, models/caseStudy.model.js and their Joi validations)
 * stores every field below; the editor's Doc / SEO / AEO / Schema tabs edit them.
 */

export interface ApiSeo {
  title?: string;
  description?: string;
  canonicalUrl?: string | null;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string | null;
  focusKeyword?: string;
  secondaryKeywords?: string[];
  index?: boolean;
  follow?: boolean;
  twitterCardType?: string;
}

export interface PeopleAlsoAsk {
  question: string;
  answer: string;
}
export interface StatsSource {
  label: string;
  url: string;
}

export interface ApiAeoGeo {
  directAnswerPrompt?: string;
  snippetCandidate?: string;
  peopleAlsoAsk?: PeopleAlsoAsk[];
  semanticSummary?: string;
  keyTakeaways?: string[];
  statsSources?: StatsSource[];
  authorCredibility?: string;
  reviewedBy?: string;
  allowAiCrawler?: boolean;
}

export interface ApiSchemaSettings {
  type?: string;
  customSchemaJson?: Record<string, unknown> | null;
}

/** What the editor holds for the Schema tab: the custom JSON-LD is edited as text. */
export interface EditorSchema {
  type?: string;
  customSchemaJson?: string | Record<string, unknown> | null;
}

const orNull = (value: string | null | undefined) => (value === undefined ? undefined : value?.trim() ? value.trim() : null);
const definedOnly = <T extends Record<string, unknown>>(obj: T) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;

const qaList = (value: unknown): PeopleAlsoAsk[] =>
  Array.isArray(value)
    ? value
        .filter((x): x is PeopleAlsoAsk => Boolean(x) && typeof x === 'object' && typeof x.question === 'string')
        .map((x) => ({ question: x.question, answer: typeof x.answer === 'string' ? x.answer : '' }))
    : [];
const sourceList = (value: unknown): StatsSource[] =>
  Array.isArray(value)
    ? value
        .filter((x): x is StatsSource => Boolean(x) && typeof x === 'object' && typeof x.url === 'string')
        .map((x) => ({ label: typeof x.label === 'string' ? x.label : '', url: x.url }))
    : [];

// --- API → editor ---------------------------------------------------------------------------------

export function seoToEditor(seo: ApiSeo | undefined) {
  return {
    title: seo?.title ?? '',
    description: seo?.description ?? '',
    focusKeyword: seo?.focusKeyword ?? '',
    secondaryKeywords: seo?.secondaryKeywords ?? [],
    canonicalUrl: seo?.canonicalUrl ?? '',
    index: seo?.index !== false,
    follow: seo?.follow !== false,
    ogTitle: seo?.ogTitle ?? '',
    ogDescription: seo?.ogDescription ?? '',
    ogImage: seo?.ogImage ?? '',
    twitterCardType: seo?.twitterCardType ?? 'summary_large_image',
  };
}

export function aeoGeoToEditor(aeo: ApiAeoGeo | undefined) {
  return {
    directAnswerPrompt: aeo?.directAnswerPrompt ?? '',
    snippetCandidate: aeo?.snippetCandidate ?? '',
    peopleAlsoAsk: qaList(aeo?.peopleAlsoAsk),
    semanticSummary: aeo?.semanticSummary ?? '',
    keyTakeaways: aeo?.keyTakeaways ?? [],
    statsSources: sourceList(aeo?.statsSources),
    authorCredibility: aeo?.authorCredibility ?? '',
    reviewedBy: aeo?.reviewedBy ?? '',
    allowAiCrawler: aeo?.allowAiCrawler !== false,
  };
}

export function schemaToEditor(settings: ApiSchemaSettings | undefined, defaultType: string) {
  const custom = settings?.customSchemaJson;
  return {
    type: settings?.type || defaultType,
    customSchemaJson: custom && typeof custom === 'object' ? JSON.stringify(custom, null, 2) : null,
  };
}

// --- editor → API ---------------------------------------------------------------------------------

export function seoToApi(seo: Partial<ApiSeo> | undefined) {
  if (!seo) return undefined;
  return definedOnly({
    title: seo.title,
    description: seo.description,
    canonicalUrl: orNull(seo.canonicalUrl),
    ogTitle: seo.ogTitle,
    ogDescription: seo.ogDescription,
    ogImage: orNull(seo.ogImage),
    focusKeyword: seo.focusKeyword,
    secondaryKeywords: seo.secondaryKeywords,
    index: seo.index,
    follow: seo.follow,
    twitterCardType: seo.twitterCardType,
  });
}

export function aeoGeoToApi(aeo: Partial<ApiAeoGeo> | undefined) {
  if (!aeo) return undefined;
  return definedOnly({
    directAnswerPrompt: aeo.directAnswerPrompt,
    snippetCandidate: aeo.snippetCandidate,
    peopleAlsoAsk: aeo.peopleAlsoAsk === undefined ? undefined : qaList(aeo.peopleAlsoAsk),
    semanticSummary: aeo.semanticSummary,
    keyTakeaways: aeo.keyTakeaways,
    statsSources: aeo.statsSources === undefined ? undefined : sourceList(aeo.statsSources),
    authorCredibility: aeo.authorCredibility,
    reviewedBy: aeo.reviewedBy,
    allowAiCrawler: aeo.allowAiCrawler,
  });
}

/**
 * The backend stores custom JSON-LD as an object. Blank text clears it; text that is not a JSON object is
 * left out of the save (the Schema tab already flags it as invalid), so a typo never wipes the stored one.
 */
function customSchemaToApi(value: EditorSchema['customSchemaJson']): Record<string, unknown> | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === 'object') return Array.isArray(value) ? undefined : value;
  if (!value.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

export function schemaToApi(schema: EditorSchema | undefined): ApiSchemaSettings | undefined {
  if (!schema?.type) return undefined;
  return definedOnly({ type: schema.type, customSchemaJson: customSchemaToApi(schema.customSchemaJson) });
}
