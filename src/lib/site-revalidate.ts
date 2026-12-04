import { after } from 'next/server';
import { siteConfig } from '../config/site';
import { logger } from './logger';

/**
 * Tells vionsys.com to refresh its cache (POST /api/revalidate/cms) when live content changes.
 * Without this call the website keeps serving its cached pages (R2) until its hourly refresh.
 * The call runs after the CMS has answered (`after`), so saving never waits on the website,
 * and a failure is only logged: the content is saved either way.
 */

type ContentType = 'blog' | 'case-study';

interface ContentState {
  slug: string;
  status: string;
}

const isLive = (state: ContentState | null | undefined) => state?.status === 'PUBLISHED';

/**
 * Compares an item before and after a change (null = it did not exist) and, if a live page is
 * affected, schedules the webhook. Drafts that stay drafts (autosave) do not trigger it.
 */
export function revalidateSiteOnChange(contentType: ContentType, before: ContentState | null, current: ContentState | null) {
  if (!isLive(before) && !isLive(current)) return;

  const action = !current ? 'delete' : !isLive(current) ? 'unpublish' : isLive(before) ? 'update' : 'publish';
  const slug = (current ?? before)!.slug;
  const previousSlug = before && current && before.slug !== current.slug ? before.slug : undefined;

  after(() => sendWebhook({ contentType, action, slug, previousSlug }));
}

async function sendWebhook(body: { contentType: ContentType; action: string; slug: string; previousSlug?: string }) {
  // Comma-separated, so the CMS can refresh more than one copy of the site (e.g. Vercel and Cloudflare).
  const urls = siteConfig.revalidateUrl.split(',').map((u) => u.trim()).filter(Boolean);
  // No built-in default: a missing secret must not send a guessable one.
  const secret = process.env.FRONTEND_REVALIDATE_SECRET?.trim();
  if (urls.length === 0 || !secret) {
    logger.warn('Website revalidation skipped: FRONTEND_REVALIDATE_URL or FRONTEND_REVALIDATE_SECRET is not set.');
    return;
  }
  await Promise.all(urls.map((url) => postWebhook(url, secret, body)));
}

async function postWebhook(url: string, secret: string, body: { contentType: ContentType; action: string; slug: string }) {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-revalidate-secret': secret },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      logger.error(`Website revalidation at ${url} answered ${res.status} for ${body.contentType} "${body.slug}"`, await res.text().catch(() => ''));
      return;
    }
    logger.info(`Website revalidated at ${url}: ${body.action} ${body.contentType} "${body.slug}"`);
  } catch (error) {
    logger.error(`Website revalidation at ${url} failed for ${body.contentType} "${body.slug}"`, error);
  }
}
