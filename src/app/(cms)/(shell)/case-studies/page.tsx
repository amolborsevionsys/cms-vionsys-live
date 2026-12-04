import React from 'react';
import { requireAuthPage } from '@/features/auth/require-auth';
import { CaseStudyListTable } from '@/components/cms/shared/CaseStudyListTable';
import { CmsNotice, apiErrorMessage } from '@/components/cms/shared/CmsNotice';
import { parseStatusParam } from '@/lib/list-filters';
import { listCaseStudyRows } from '@/lib/backend/caseStudies';

interface CaseStudiesListPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function CaseStudiesListPage({ searchParams }: CaseStudiesListPageProps) {
  await requireAuthPage();
  const { status } = await searchParams;

  let caseStudies;
  try {
    caseStudies = (await listCaseStudyRows()).sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch (error) {
    return (
      <>
        <CmsNotice tone="error" title="Case studies could not be loaded" message={apiErrorMessage(error)} />
      </>
    );
  }

  return (
    <>
      <CaseStudyListTable caseStudies={caseStudies} initialStatus={parseStatusParam(status)} />
    </>
  );
}

export const dynamic = 'force-dynamic';
