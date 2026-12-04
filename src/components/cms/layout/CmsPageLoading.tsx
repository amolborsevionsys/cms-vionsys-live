import React from 'react';

/**
 * Full-screen loader shown by the `loading.tsx` files while a CMS page waits for the backend API
 * (lists, and a single blog post or case study opened for editing or preview). The page appears once
 * all of its data has arrived. The logo flip lives in globals.css (`cms-logo-flip`); with reduced
 * motion the logo stays still and the caption says what is happening.
 */
export function CmsPageLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="cms-loader fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-white"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- same static logo the sidebar uses */}
      <img src="/logo-icon.png" alt="" width={56} height={56} className="cms-logo-flip h-14 w-14 object-contain" />
      <span className="text-xs font-semibold text-slate-400">Loading…</span>
    </div>
  );
}

export default CmsPageLoading;
