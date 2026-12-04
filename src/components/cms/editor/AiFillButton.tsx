'use client';

import React, { useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import type { FillRequest, FillResult } from '@/features/ai/fill-metadata';

export type FillMode = 'empty' | 'all';

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500';

/**
 * Fills the Doc, SEO, AEO and Schema fields from the content on the page. "Fill empty fields" keeps
 * everything already written; "Rewrite all" replaces it. The page itself is never changed.
 */
export function AiFillButton({
  buildRequest,
  onApply,
}: {
  /** The current page, read at click time so unsaved changes are included. */
  buildRequest: () => FillRequest;
  /** Applies the suggestions; returns how many fields changed. */
  onApply: (result: FillResult, mode: FillMode) => number;
}) {
  const [busy, setBusy] = useState<FillMode | null>(null);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const run = async (mode: FillMode) => {
    if (busy) return;
    setBusy(mode);
    setMessage(null);
    try {
      const res = await fetch('/api/cms/ai/fill-metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildRequest()),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.success) throw new Error(body?.error?.message || `The AI request failed (${res.status}).`);
      const changed = onApply(body.data as FillResult, mode);
      setMessage(
        changed
          ? { tone: 'ok', text: `Filled ${changed} field${changed === 1 ? '' : 's'}. Check them in the Doc, SEO, AEO and Schema tabs, then save.` }
          : { tone: 'ok', text: 'Every field already had a value, so nothing changed. Use “Rewrite all” to replace them.' }
      );
    } catch (error) {
      setMessage({ tone: 'error', text: error instanceof Error ? error.message : 'The AI request failed.' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-label="Fill with AI" className="space-y-2 rounded-xl border border-brand-100 bg-brand-50/40 p-3">
      <div className="flex items-start gap-2">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden />
        <p className="text-[12px] leading-snug text-slate-600">
          Write the summary, tags, SEO, AEO and schema fields from the content on the page. The page itself is not changed.
        </p>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => run('empty')}
          disabled={busy !== null}
          className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-xs text-white hover:bg-brand-700 disabled:cursor-wait disabled:opacity-70 ${focusRing}`}
        >
          {busy === 'empty' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Sparkles className="h-3.5 w-3.5" aria-hidden />}
          {busy === 'empty' ? 'Filling…' : 'Fill empty fields'}
        </button>
        <button
          type="button"
          onClick={() => run('all')}
          disabled={busy !== null}
          title="Replace every one of these fields, including ones you wrote"
          className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-70 ${focusRing}`}
        >
          {busy === 'all' && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
          Rewrite all
        </button>
      </div>
      <p role="status" aria-live="polite" className={`text-[12px] ${message?.tone === 'error' ? 'text-rose-700' : 'text-slate-600'}`}>
        {busy ? 'Reading the page… this can take up to a minute if the AI is busy (it retries automatically).' : message?.text}
      </p>
    </section>
  );
}

export default AiFillButton;
