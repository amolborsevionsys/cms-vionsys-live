import React from 'react';
import { AlertTriangle, PlugZap } from 'lucide-react';

interface CmsNoticeProps {
  /** `pending`: the CMS API has no endpoint for this yet. `error`: the API call failed. */
  tone: 'pending' | 'error';
  title: string;
  message: string;
  /** For `pending`: the endpoints the backend needs, shown so the gap is concrete. */
  endpoints?: string[];
}

/** Explains why a CMS page has no data, instead of showing an empty or broken screen. */
export function CmsNotice({ tone, title, message, endpoints }: CmsNoticeProps) {
  const Icon = tone === 'pending' ? PlugZap : AlertTriangle;
  const colors =
    tone === 'pending' ? 'border-amber-200 bg-amber-50/60 text-amber-900' : 'border-red-200 bg-red-50/60 text-red-900';

  return (
    <div role="status" className={`max-w-3xl rounded-xl border p-6 ${colors}`}>
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
        <div className="space-y-2">
          <h2 className="text-sm font-bold">{title}</h2>
          <p className="text-xs leading-relaxed opacity-90">{message}</p>
          {endpoints && endpoints.length > 0 && (
            <ul className="mt-2 space-y-1 font-mono text-[11px] opacity-80">
              {endpoints.map((endpoint) => (
                <li key={endpoint}>{endpoint}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

/** The message for a failed API call: the API's own message when there is one. */
export function apiErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'The CMS API could not be reached.';
}
