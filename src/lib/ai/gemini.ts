import { z } from 'zod';

/**
 * Gemini client for the CMS's AI features (document import and "Fill with AI"), over the REST API (no SDK).
 * Env: GEMINI_API_KEY (required), GEMINI_MODEL (default below). Server only: the key never reaches the browser.
 *
 * Retries follow the website's assistant (vionsysdotcom lib/assistant/gemini.ts): temporary failures are
 * tried again after 2 s, 4 s and 8 s; other errors fail at once.
 */

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_MODEL = 'gemini-2.5-flash';

export const geminiConfigured = () => Boolean(process.env.GEMINI_API_KEY?.trim());

const GeminiResponse = z.object({
  candidates: z
    .array(
      z.object({
        content: z.object({ parts: z.array(z.object({ text: z.string().optional() })).optional() }).optional(),
        finishReason: z.string().optional(),
      })
    )
    .optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
});

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly status?: number
  ) {
    super(message);
    this.name = 'GeminiError';
  }
}

/** Text, or a file sent inline (PDFs are read by Gemini directly, including their layout and tables). */
export type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

/** Waits before each retry: 2 s, then 4 s, then 8 s (exponential backoff, 3 retries after the first try). */
export const RETRY_DELAYS_MS = [2_000, 4_000, 8_000] as const;
/** Temporary failures worth another try: timeout, rate limit, server errors. 400/401/403/404 won't change on retry. */
const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);
/** A `Retry-After` from Gemini may lengthen a wait, up to this cap. */
const MAX_RETRY_AFTER_MS = 10_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Retry-After as milliseconds (seconds or an HTTP date), or 0 when absent. */
function retryAfterMs(res: Response): number {
  const value = res.headers.get('retry-after');
  if (!value) return 0;
  const seconds = Number(value);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
  return Math.min(Math.max(0, ms), MAX_RETRY_AFTER_MS);
}

/**
 * POST to Gemini with retries on temporary failures (network errors, timeouts, 408/429/5xx), waiting
 * `delays` between attempts. Other HTTP errors fail at once. Throws GeminiError after the last try.
 */
async function postWithRetry(
  url: string,
  init: Omit<RequestInit, 'signal'>,
  timeoutMs: number,
  delays: readonly number[]
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const delay = delays[attempt];
    let failure: GeminiError;
    let wait: number = delay ?? 0;
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) return res;
      const detail = await res.text().catch(() => '');
      failure = new GeminiError(`HTTP ${res.status}: ${detail.slice(0, 300)}`, res.status);
      if (!RETRYABLE_STATUS.has(res.status)) throw failure;
      wait = Math.max(wait, retryAfterMs(res));
    } catch (error) {
      if (error instanceof GeminiError && !RETRYABLE_STATUS.has(error.status ?? 0)) throw error;
      failure =
        error instanceof GeminiError
          ? error
          : new GeminiError(`request failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (delay === undefined) throw failure; // Out of retries.
    console.error(`[CMS AI] Gemini attempt ${attempt + 1} failed (${failure.message.slice(0, 80)}); retrying in ${wait / 1000} s`);
    await sleep(wait);
  }
}

interface GenerateOptions<T> {
  system: string;
  /** The request: text and/or inline files. */
  parts: GeminiPart[];
  /**
   * JSON Schema the reply must follow (sent as responseJsonSchema, which takes standard JSON Schema with
   * lowercase types; the website's assistant uses the older OpenAPI-style responseSchema instead).
   */
  responseSchema: Record<string, unknown>;
  /** Validates the parsed JSON reply. */
  parse: z.ZodType<T>;
  /** Per attempt. */
  timeoutMs?: number;
  /** Leave unset for long replies: on Gemini 2.5 the model's thinking also counts against this limit. */
  maxOutputTokens?: number;
  temperature?: number;
  /** Waits between attempts; fewer for long requests so the whole call fits the route's time limit. */
  retryDelaysMs?: readonly number[];
}

/**
 * Asks Gemini for a JSON reply matching `responseSchema`. Returns null when the reply is blocked, cut off
 * or does not match `parse`; throws GeminiError when Gemini cannot be reached after the retries.
 */
export async function generateJson<T>({
  system,
  parts,
  responseSchema,
  parse,
  timeoutMs = 25_000,
  maxOutputTokens,
  temperature = 0.3,
  retryDelaysMs = RETRY_DELAYS_MS,
}: GenerateOptions<T>): Promise<T | null> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new GeminiError('GEMINI_API_KEY is not set on the CMS server.', 503);
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;

  const res = await postWithRetry(
    `${ENDPOINT}/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature, maxOutputTokens, responseMimeType: 'application/json', responseJsonSchema: responseSchema },
      }),
      cache: 'no-store',
    },
    timeoutMs,
    retryDelaysMs
  );

  const body = GeminiResponse.safeParse(await res.json().catch(() => null));
  if (!body.success) return null;
  const candidate = body.data.candidates?.[0];
  if (candidate?.finishReason === 'MAX_TOKENS') throw new GeminiError('The reply was cut off: the content is too long for one pass.', 413);
  const text = candidate?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!text || body.data.promptFeedback?.blockReason) return null;

  try {
    const result = parse.safeParse(JSON.parse(text));
    if (!result.success) console.error('[CMS AI] Gemini reply did not match the schema', result.error.issues.slice(0, 5));
    return result.success ? result.data : null;
  } catch {
    console.error(`[CMS AI] Gemini reply was not valid JSON (finish reason: ${candidate?.finishReason ?? 'unknown'})`);
    return null;
  }
}
