import { randomUUID } from 'node:crypto';
import { generateJson, type GeminiPart } from '@/lib/ai/gemini';
import { AiInputError } from '@/lib/ai/route';
import { CATEGORY_OPTIONS } from '@/lib/backend/categories';
import { EXTRACTION_JSON_SCHEMA, extractionSchema, type CaseStudyExtraction } from '@/features/case-studies/import/import.schema';
import { blogExtractionSchema, buildBlogExtractionJsonSchema, type BlogExtraction } from '@/features/blogs/import/blog-import.schema';

/**
 * AI import for the left-hand AI tab: reads a PDF or Word file and returns the content in the editor's
 * structure, for the user to review and apply. Nothing is saved, and the file is not kept: client documents
 * may be confidential.
 */

export const MAX_IMPORT_BYTES = 4 * 1024 * 1024; // Vercel caps request bodies at 4.5 MB

type FileKind = 'pdf' | 'docx';

/** Identify the file from its first bytes, not its name or the browser's MIME type. */
function detectFileKind(buffer: Buffer): FileKind | 'doc' | null {
  if (buffer.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  // DOCX is a ZIP container with a word/ folder.
  if (buffer[0] === 0x50 && buffer[1] === 0x4b && buffer.includes(Buffer.from('word/'))) return 'docx';
  // Legacy Word 97-2003 (.doc) OLE container.
  if (buffer.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))) return 'doc';
  return null;
}

/**
 * What Gemini reads: PDFs as the original file (it reads the layout, tables and scanned pages); Word files
 * as HTML from mammoth, which keeps headings, lists and tables.
 */
async function documentParts(buffer: Buffer, instruction: string): Promise<GeminiPart[]> {
  if (buffer.length > MAX_IMPORT_BYTES) {
    throw new AiInputError('The file is larger than 4 MB. Compress it or split it into smaller files.', 'FILE_TOO_LARGE', 413);
  }
  const kind = detectFileKind(buffer);
  if (kind === 'doc') {
    throw new AiInputError('Old Word files (.doc) are not supported. Save it as .docx or PDF and upload again.', 'UNSUPPORTED_FILE', 415);
  }
  if (!kind) throw new AiInputError('Only PDF and Word (.docx) files can be imported.', 'UNSUPPORTED_FILE', 415);

  if (kind === 'pdf') {
    return [{ inlineData: { mimeType: 'application/pdf', data: buffer.toString('base64') } }, { text: instruction }];
  }

  const mammoth = (await import('mammoth')).default;
  let html: string;
  try {
    html = (await mammoth.convertToHtml({ buffer })).value;
  } catch {
    throw new AiInputError('This Word file could not be read. Re-save it as .docx and try again.', 'UNREADABLE_FILE', 422);
  }
  if (!html.replace(/<[^>]*>/g, '').trim()) throw new AiInputError('This Word file has no text to import.', 'EMPTY_FILE', 422);
  return [{ text: `${instruction}\n\nDOCUMENT (converted from Word to HTML):\n\n${html}` }];
}

const badOutput = () => new AiInputError('The AI returned content in an unexpected format. Try again.', 'AI_BAD_OUTPUT', 502);

// One retry only: reading a long document can take over a minute, and the route has 300 s in all.
const IMPORT_OPTIONS = { timeoutMs: 120_000, retryDelaysMs: [3_000], temperature: 0.2 } as const;

export interface ImportResult<T> {
  extraction: T;
  /** Shape the AI tab expects; the document itself is not stored. */
  source: { id: string; fileName: string; chunkCount: number; createdAt: string };
  warnings: string[];
}

const sourceFor = (fileName: string) => ({ id: randomUUID(), fileName, chunkCount: 0, createdAt: new Date().toISOString() });

// --- Case study ---------------------------------------------------------------------------------------

const CASE_STUDY_PROMPT = `You extract structured case-study content for Vionsys, an IT services company, from a client project document.

Rules:
- Use only information in the document. Never invent clients, numbers, dates, names or quotes. If something is not in the document, leave the field empty ("" or []) and list it in "missing".
- Keep figures exactly as written. You may tighten wording for readability, but keep the facts and the document's terminology.
- challenge: the client's situation and problem. approach: what was done and how. Use paragraphs, and bullets/numbered lists where the source lists things.
- metrics: only quantified outcomes from the document. value = the number with its unit (e.g. "40%", "3x", "$1.2M"); label = what it measures.
- testimonial: only a verbatim quote attributed to a person at the client.
- processSteps: the delivery phases in order, if the document describes them.
- faqs: up to 5 questions a prospective client would ask, answered strictly from the document. Empty if the document cannot answer them.
- cta: a short, factual closing call to action about working with Vionsys on similar projects.
- extraSections: substantial content that fits nowhere else (technology stack, team, integrations, timeline).
- tables: transcribe every table faithfully.
- seo: write the meta title and description from the document's content.`;

export async function importCaseStudyDocument(fileName: string, buffer: Buffer): Promise<ImportResult<CaseStudyExtraction>> {
  const parts = await documentParts(buffer, 'Extract the case study from this document into the required JSON structure.');
  const extraction = await generateJson({
    system: CASE_STUDY_PROMPT,
    parts,
    responseSchema: EXTRACTION_JSON_SCHEMA as Record<string, unknown>,
    parse: extractionSchema,
    ...IMPORT_OPTIONS,
  });
  if (!extraction) throw badOutput();
  return { extraction, source: sourceFor(fileName), warnings: [] };
}

// --- Blog post ----------------------------------------------------------------------------------------

const BLOG_PROMPT = `You convert a document into a blog post for Vionsys, an IT services company.

Rules:
- body: convert the WHOLE document faithfully, in order. Keep the author's wording, facts, figures and structure. Do not summarise, shorten, reorder or add content. Only fix formatting: real headings become heading2 (main sections) or heading3 (sub-sections), lists become bullets/numbered, quotations become quote, tables become table.
- Do not repeat the article title as the first heading of the body.
- Never invent facts, statistics, names or quotes. If something is missing, leave the field empty and list it in "missing".
- excerpt, seo and aeo fields are written by you from the document's content: accurate, specific, no hype.
- category: pick the closest existing category only if it clearly fits; otherwise "".
- faqs: only questions the document can actually answer.`;

export async function importBlogDocument(fileName: string, buffer: Buffer): Promise<ImportResult<BlogExtraction>> {
  const parts = await documentParts(buffer, 'Convert this document into the required blog post JSON structure.');
  const extraction = await generateJson({
    system: BLOG_PROMPT,
    parts,
    responseSchema: buildBlogExtractionJsonSchema(CATEGORY_OPTIONS.map((c) => c.name)) as Record<string, unknown>,
    parse: blogExtractionSchema,
    ...IMPORT_OPTIONS,
  });
  if (!extraction) throw badOutput();
  return { extraction, source: sourceFor(fileName), warnings: [] };
}
