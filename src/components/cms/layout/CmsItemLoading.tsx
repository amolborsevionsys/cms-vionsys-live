import React from 'react';

/**
 * Full-screen loader shown while a single blog post or case study loads from the backend API (opened
 * for editing or preview); the page appears once all of its data has arrived. Section pages use the
 * CmsPageLoading skeleton instead. The logo flip lives in globals.css (`cms-logo-flip`); with reduced
 * motion the logo stays still and the caption says what is happening.
 */
export function CmsItemLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="cms-loader fixed inset-0 z-100 flex flex-col items-center justify-center gap-4 bg-white"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- same static logo the sidebar uses */}
      <img src="/logo-icon.png" alt="" width={56} height={56} className="cms-logo-flip h-14 w-14 object-contain" />
      <span className="text-xs font-semibold text-slate-400">Loading…</span>
    </div>
  );
}

export default CmsItemLoading;
