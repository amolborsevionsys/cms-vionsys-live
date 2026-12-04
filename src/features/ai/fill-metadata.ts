import { z } from 'zod';

/**
 * "Fill with AI": writes the Doc, SEO, AEO and Schema fields of a blog post or case study from the content
 * already on the page. It never writes the page itself (that is the AI import in the left-hand toolbox), and
 * never fields it cannot know from the content: author credentials, reviewers, source links, images, URLs.
 */

export const BLOG_SCHEMA_TYPES = ['BlogPosting', 'Article', 'HowTo', 'FAQPage'] as const;
export const CASE_STUDY_SCHEMA_TYPES = ['CaseStudy/WebPage', 'FAQPage'] as const;

/** What the editor sends. */
export const fillRequestSchema = z.object({
  contentType: z.enum(['blog', 'case-study']),
  title: z.string().max(300).default(''),
  slug: z.string().max(300).default(''),
  /** The whole piece as plain text with simple section markers, built by the editor. */
  content: z.string().max(200_000),
  services: z.array(z.object({ id: z.string(), label: z.string() })).max(100).default([]),
  categories: z.array(z.object({ id: z.string(), name: z.string() })).max(100).default([]),
});
export type FillRequest = z.infer<typeof fillRequestSchema>;

/** Characters of content sent to the model; plenty for metadata, and keeps the request fast. */
const MAX_CONTENT_CHARS = 30_000;
export const MIN_CONTENT_CHARS = 80;

const str = { type: 'string' } as const;
const strList = (description: string) => ({ type: 'array', items: str, description }) as const;

export function buildFillJsonSchema(req: FillRequest) {
  const schemaTypes = req.contentType === 'blog' ? BLOG_SCHEMA_TYPES : CASE_STUDY_SCHEMA_TYPES;
  const properties: Record<string, unknown> = {
    excerpt: { ...str, description: 'Summary for listings and cards: one or two sentences, 120-160 characters.' },
    tags: strList('3 to 8 short topic tags, lowercase, no # sign.'),
    seoTitle: { ...str, description: 'Meta title, 50-60 characters, containing the focus keyword. No site name.' },
    seoDescription: { ...str, description: 'Meta description, 140-160 characters, specific, with the focus keyword.' },
    focusKeyword: { ...str, description: 'The main search phrase this page should rank for (2-5 words).' },
    secondaryKeywords: strList('3 to 6 related search phrases.'),
    ogTitle: { ...str, description: 'Social share title, up to 70 characters.' },
    ogDescription: { ...str, description: 'Social share description, up to 200 characters.' },
    directAnswerPrompt: { ...str, description: 'The main question a searcher asks that this page answers.' },
    snippetCandidate: { ...str, description: 'A direct 40-60 word answer to that question, from the content.' },
    semanticSummary: { ...str, description: 'A factual 2-3 sentence summary for AI answer engines.' },
    keyTakeaways: strList('3 to 5 key takeaways, one sentence each, from the content.'),
    peopleAlsoAsk: {
      type: 'array',
      description: '3 to 5 questions readers also ask, answered only from the content (1-3 sentences each).',
      items: { type: 'object', properties: { question: str, answer: str }, required: ['question', 'answer'] },
    },
    schemaType: { type: 'string', enum: [...schemaTypes], description: 'The structured-data type that fits the page best.' },
  };
  const required = Object.keys(properties);

  if (req.services.length) {
    properties.serviceIds = {
      type: 'array',
      items: { type: 'string', enum: req.services.map((s) => s.id) },
      description: 'Vionsys services this page is about (ids from the list given). Empty if none clearly fits.',
    };
    required.push('serviceIds');
  }
  if (req.contentType === 'blog' && req.categories.length) {
    properties.categoryId = {
      type: 'string',
      enum: [...req.categories.map((c) => c.id), ''],
      description: 'The best-fitting category id, or "" if none clearly fits.',
    };
    required.push('categoryId');
  }
  return { type: 'object', properties, required };
}

export const SYSTEM_PROMPT = `You write search and publishing metadata for Vionsys, an IT services company, from the content of a blog post or case study.

Rules:
- Use only the content you are given. Never invent clients, numbers, results, names, quotes or dates.
- Be specific to this content: no generic marketing phrases, no hype, no emojis, no clickbait.
- Respect the length limits in the field descriptions.
- Write in the same language as the content.
- The FAQ answers and the snippet must be answerable from the content; leave a list empty rather than guess.`;

export function buildFillPrompt(req: FillRequest): string {
  const content = req.content.slice(0, MAX_CONTENT_CHARS);
  const lines = [
    `Content type: ${req.contentType === 'blog' ? 'blog post' : 'case study'}`,
    `Title: ${req.title || '(no title yet)'}`,
    req.slug ? `URL slug: ${req.slug}` : '',
    req.services.length ? `Vionsys services (id: name):\n${req.services.map((s) => `- ${s.id}: ${s.label}`).join('\n')}` : '',
    req.contentType === 'blog' && req.categories.length
      ? `Blog categories (id: name):\n${req.categories.map((c) => `- ${c.id}: ${c.name}`).join('\n')}`
      : '',
    `CONTENT${req.content.length > MAX_CONTENT_CHARS ? ' (beginning only)' : ''}:\n${content}`,
    'Write the metadata for this page in the required JSON structure.',
  ];
  return lines.filter(Boolean).join('\n\n');
}

const text = (max: number) =>
  z
    .string()
    .catch('')
    .transform((s) => s.replace(/\s+/g, ' ').trim().slice(0, max));
const list = (maxItems: number, maxLength: number) =>
  z
    .array(z.string())
    .catch([])
    .transform((items) => [...new Set(items.map((s) => s.replace(/\s+/g, ' ').trim().slice(0, maxLength)).filter(Boolean))].slice(0, maxItems));

/** The model's reply, cleaned: trimmed, length-capped, duplicates removed. Unknown ids are dropped by the route. */
export const fillResultSchema = z.object({
  excerpt: text(300),
  tags: list(10, 40).transform((tags) => tags.map((t) => t.replace(/^#/, '').toLowerCase())),
  seoTitle: text(90),
  seoDescription: text(220),
  focusKeyword: text(80),
  secondaryKeywords: list(8, 80),
  ogTitle: text(100),
  ogDescription: text(250),
  directAnswerPrompt: text(200),
  snippetCandidate: text(600),
  semanticSummary: text(800),
  keyTakeaways: list(6, 300),
  peopleAlsoAsk: z
    .array(z.object({ question: z.string(), answer: z.string() }))
    .catch([])
    .transform((items) =>
      items
        .map((i) => ({ question: i.question.trim().slice(0, 200), answer: i.answer.trim().slice(0, 800) }))
        .filter((i) => i.question && i.answer)
        .slice(0, 6)
    ),
  schemaType: z.string().catch(''),
  serviceIds: list(10, 100).optional(),
  categoryId: z.string().catch('').optional(),
});
export type FillResult = z.infer<typeof fillResultSchema>;
