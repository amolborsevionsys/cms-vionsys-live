import React from 'react';
import { CmsShell } from '@/components/cms/layout/CmsShell';

/**
 * Shared frame for the CMS list and settings pages. Because it is a layout, the sidebar is created once
 * and stays in place while only the page area changes. The editors and previews (app/(cms)/blogs/[id],
 * app/(cms)/case-studies/[id], …/new) are outside this group and stay full-screen.
 */
export default function ShellLayout({ children }: { children: React.ReactNode }) {
  return <CmsShell>{children}</CmsShell>;
}
