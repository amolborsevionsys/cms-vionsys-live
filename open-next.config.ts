import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

/**
 * OpenNext on Cloudflare for the CMS. Nearly every page is rendered per request (signed-in users,
 * data from the backend API), so there is no ISR to store: the few prerendered pages are served
 * from the Worker's static assets, and no R2, D1 or Durable Object is needed.
 */
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true,
});
