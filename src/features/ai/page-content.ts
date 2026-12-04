/**
 * The whole blog post or case study as plain text with simple section markers, for "Fill with AI".
 * Runs in the browser on the editor's live state, so unsaved changes are included.
 */

const ENTITIES: Record<string, string> = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

export function htmlToText(html: string | null | undefined): string {
  return (html ?? '')
    .replace(/<(br|\/p|\/h[1-6]|\/li|\/tr|\/blockquote|\/pre|\/div)[^>]*>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m] ?? m)
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

type Loose = Record<string, unknown>;
const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const arr = (v: unknown): Loose[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as Loose[]) : []);

function section(title: string, body: string | string[]): string {
  const text = (Array.isArray(body) ? body.filter(Boolean).join('\n') : body).trim();
  return text ? `## ${title}\n${text}` : '';
}

export function buildPageText({
  contentType,
  doc,
  bodyHtml,
}: {
  contentType: 'blog' | 'case-study';
  doc: Loose;
  /** Blog body, or a case study's challenge section. */
  bodyHtml: string;
}): string {
  const parts: string[] = [`# ${s(doc.title) || 'Untitled'}`];

  if (contentType === 'blog') {
    parts.push(section('Summary', s(doc.excerpt)), section('Article', htmlToText(bodyHtml)));
    return parts.filter(Boolean).join('\n\n');
  }

  parts.push(
    section('Project', [
      s(doc.clientName) && `Client: ${s(doc.clientName)}`,
      s(doc.industry) && `Industry: ${s(doc.industry)}`,
      s(doc.engagementType) && `Engagement: ${s(doc.engagementType).toLowerCase()}`,
    ]),
    section('Summary', s(doc.excerpt)),
    section(
      'Results',
      arr(doc.resultStats).map((m) => [s(m.value), s(m.label), s(m.description) && `(${s(m.description)})`].filter(Boolean).join(' '))
    ),
    section('The challenge', htmlToText(bodyHtml)),
    section('Our approach', htmlToText(s(doc.approachHtml))),
    section(
      'Process',
      arr(doc.processSteps).map((p, i) => `${i + 1}. ${s(p.title)}${s(p.description) ? `: ${s(p.description)}` : ''}`)
    ),
    section(
      'Client testimonial',
      s(doc.testimonialQuote)
        ? `"${s(doc.testimonialQuote)}" (${[s(doc.testimonialName), s(doc.testimonialDesignation), s(doc.testimonialCompany)].filter(Boolean).join(', ')})`
        : ''
    ),
    section('FAQ', arr(doc.faqs).map((f) => (s(f.question) ? `Q: ${s(f.question)}\nA: ${s(f.answer)}` : ''))),
    section('Call to action', [s(doc.ctaHeading), s(doc.ctaBody)])
  );

  // Extra blocks placed on the page builder canvas, in reading order.
  const layout = doc.layout as { items?: { x: number; y: number; block: { type: string; data?: Loose } }[] } | null;
  const extra = [...(layout?.items ?? [])]
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map(({ block }) => {
      if (block.type === 'heading') return s(block.data?.text) && `### ${s(block.data?.text)}`;
      if (block.type === 'text') return htmlToText(s(block.data?.html));
      if (block.type === 'table') return (block.data?.rows as string[][] | undefined)?.map((r) => r.join(' | ')).join('\n') ?? '';
      return '';
    });
  parts.push(section('More on the page', extra));

  return parts.filter(Boolean).join('\n\n');
}
