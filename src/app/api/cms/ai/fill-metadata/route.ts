import { NextRequest } from 'next/server';
import { ApiResponse } from '@/lib/api-response';
import { generateJson } from '@/lib/ai/gemini';
import { AiInputError, aiRouteError, badAiOutput, requireSignedIn } from '@/lib/ai/route';
import {
  BLOG_SCHEMA_TYPES,
  CASE_STUDY_SCHEMA_TYPES,
  MIN_CONTENT_CHARS,
  SYSTEM_PROMPT,
  buildFillJsonSchema,
  buildFillPrompt,
  fillRequestSchema,
  fillResultSchema,
} from '@/features/ai/fill-metadata';

/**
 * POST { contentType, title, slug, content, services, categories } → suggested Doc, SEO, AEO and Schema
 * fields for the editor to apply. Nothing is saved here.
 */
export async function POST(request: NextRequest) {
  const denied = await requireSignedIn();
  if (denied) return denied;

  try {
    const parsed = fillRequestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new AiInputError('The request was not understood.', 'VALIDATION_ERROR', 400);
    const req = parsed.data;
    if (req.content.replace(/\s+/g, ' ').trim().length < MIN_CONTENT_CHARS) {
      throw new AiInputError('Write some content on the page first: the AI fills these fields from it.', 'NOT_ENOUGH_CONTENT', 422);
    }

    const result = await generateJson({
      system: SYSTEM_PROMPT,
      parts: [{ text: buildFillPrompt(req) }],
      responseSchema: buildFillJsonSchema(req),
      parse: fillResultSchema,
      // 4 tries of up to 25 s plus 14 s of waiting stay inside maxDuration.
      timeoutMs: 25_000,
    });
    if (!result) return badAiOutput();

    // Keep only values the editor can use.
    const schemaTypes: readonly string[] = req.contentType === 'blog' ? BLOG_SCHEMA_TYPES : CASE_STUDY_SCHEMA_TYPES;
    const serviceIds = new Set(req.services.map((s) => s.id));
    const categoryIds = new Set(req.categories.map((c) => c.id));
    return ApiResponse.success({
      ...result,
      schemaType: schemaTypes.includes(result.schemaType) ? result.schemaType : '',
      serviceIds: (result.serviceIds ?? []).filter((id) => serviceIds.has(id)),
      categoryId: req.contentType === 'blog' && result.categoryId && categoryIds.has(result.categoryId) ? result.categoryId : '',
    });
  } catch (error) {
    return aiRouteError(error);
  }
}

export const dynamic = 'force-dynamic';
export const maxDuration = 120;
