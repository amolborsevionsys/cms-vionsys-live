import React from 'react';
import { CmsShell } from './CmsShell';

/**
 * Shown by the section `loading.tsx` files while a CMS page waits for the backend API. The sidebar and
 * top bar appear at once, so a click on a sidebar link responds immediately instead of leaving the
 * previous page on screen until the data arrives. Opening a single blog post or case study uses the
 * full-screen CmsItemLoading instead.
 */
export function CmsPageLoading() {
  return (
    <CmsShell>
      <div role="status" aria-live="polite" className="space-y-6 animate-pulse">
        <span className="sr-only">Loading…</span>
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <div className="h-6 w-48 rounded-md bg-slate-200" />
            <div className="h-4 w-72 rounded-md bg-slate-100" />
          </div>
          <div className="h-9 w-32 rounded-lg bg-slate-200" />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex items-center gap-4 border-b border-slate-100 px-5 py-4 last:border-b-0">
              <div className="h-4 flex-1 rounded-md bg-slate-100" />
              <div className="h-4 w-20 rounded-md bg-slate-100" />
              <div className="h-4 w-24 rounded-md bg-slate-100" />
            </div>
          ))}
        </div>
      </div>
    </CmsShell>
  );
}

export default CmsPageLoading;
