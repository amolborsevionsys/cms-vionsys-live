import React from 'react';
import { cookies } from 'next/headers';
import { getSession } from '../../../features/auth/auth-options';
import { CmsSidebar } from './CmsSidebar';
import { SIDEBAR_COOKIE } from './sidebar-state';
import { CmsTopbar } from './CmsTopbar';
import { PageTransitionWrapper } from './PageTransitionWrapper';

interface ShellProps {
  children: React.ReactNode;
}

/**
 * The CMS frame: sidebar on the left (fixed to the window, collapsible), top bar, and the page area,
 * which is the only part that scrolls.
 *
 * Used once by app/(cms)/(shell)/layout.tsx, so the sidebar stays mounted while you move between pages.
 * Pages outside that group (the full-screen editors) use it only for their error screens.
 */
export async function CmsShell({ children }: ShellProps) {
  const [session, cookieStore] = await Promise.all([getSession(), cookies()]);
  // Read on the server so the sidebar is drawn at the right width straight away, with no jump.
  const collapsed = cookieStore.get(SIDEBAR_COOKIE)?.value === 'collapsed';

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-slate-50/20">
      <CmsSidebar user={session} initialCollapsed={collapsed} />

      <div className="relative flex h-dvh min-w-0 flex-1 flex-col overflow-hidden">
        <CmsTopbar />
        <main className="flex-1 overflow-y-auto bg-slate-50/30 p-8">
          <PageTransitionWrapper>{children}</PageTransitionWrapper>
        </main>
      </div>
    </div>
  );
}

export default CmsShell;
