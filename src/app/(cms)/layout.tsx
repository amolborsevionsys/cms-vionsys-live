import React from 'react';
import { SessionGuard } from '@/components/cms/layout/SessionGuard';

/**
 * Every signed-in CMS page (lists, editors, previews). SessionGuard also installs the browser request queue
 * (lib/client/api-queue.ts), so API calls refused because the session ran out are renewed and replayed.
 */
export default function CmsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <SessionGuard />
    </>
  );
}
