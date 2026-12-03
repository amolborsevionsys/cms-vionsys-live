import React from 'react';
import { requireAuthPage } from '@/features/auth/require-auth';
import { CmsShell } from '@/components/cms/layout/CmsShell';
import { DashboardView } from '@/components/cms/dashboard/DashboardView';
import { CmsNotice, apiErrorMessage } from '@/components/cms/shared/CmsNotice';
import { getDashboardData } from '@/features/dashboard/dashboard.service';

export default async function DashboardPage() {
  const session = await requireAuthPage();

  let data;
  try {
    data = await getDashboardData();
  } catch (error) {
    return (
      <CmsShell>
        <CmsNotice tone="error" title="The dashboard could not be loaded" message={apiErrorMessage(error)} />
      </CmsShell>
    );
  }

  return (
    <CmsShell>
      <DashboardView data={data} userName={session.name} />
    </CmsShell>
  );
}

export const dynamic = 'force-dynamic';
