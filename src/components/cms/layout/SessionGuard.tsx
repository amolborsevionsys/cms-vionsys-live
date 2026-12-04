'use client';

import React, { useEffect, useRef, useState } from 'react';
import { LogIn } from 'lucide-react';
import { SESSION_EXPIRED_EVENT, type SessionExpiredDetail } from '@/lib/client/api-queue';

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500';

/**
 * Shown when the session could not be renewed. Nothing on the page is lost: the requests that were refused
 * (saves included) wait in the queue. The user signs in again in another tab, then continues here and the
 * waiting requests are sent.
 */
export function SessionGuard() {
  const [open, setOpen] = useState(false);
  const resumers = useRef<(() => void)[]>([]);
  const continueRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onExpired = (event: Event) => {
      resumers.current.push((event as CustomEvent<SessionExpiredDetail>).detail.resume);
      setOpen(true);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  useEffect(() => {
    if (open) continueRef.current?.focus();
  }, [open]);

  if (!open) return null;

  const resume = () => {
    const waiting = resumers.current;
    resumers.current = [];
    setOpen(false);
    waiting.forEach((r) => r());
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="session-guard-title"
        aria-describedby="session-guard-body"
        className="w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-2xl"
      >
        <h2 id="session-guard-title" className="text-base text-slate-900">
          Sign in again to keep working
        </h2>
        <p id="session-guard-body" className="text-sm text-slate-600">
          Your session has ended. Nothing is lost: your changes are still on this page and waiting to be saved. Sign in
          in a new tab, then come back and press Continue.
        </p>
        <div className="flex justify-end gap-2">
          <a
            href="/login"
            target="_blank"
            rel="noopener"
            className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 ${focusRing}`}
          >
            <LogIn className="h-3.5 w-3.5" aria-hidden />
            Sign in (new tab)
          </a>
          <button
            ref={continueRef}
            type="button"
            onClick={resume}
            className={`cursor-pointer rounded-lg bg-brand-600 px-3 py-2 text-xs text-white hover:bg-brand-700 ${focusRing}`}
          >
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}

export default SessionGuard;
