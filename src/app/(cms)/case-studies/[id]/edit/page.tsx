import React from 'react';
import { notFound } from 'next/navigation';
import { requireAuthPage } from '@/features/auth/require-auth';
import { ContentEditorShell } from '@/components/cms/editor/ContentEditorShell';
import { CmsShell } from '@/components/cms/layout/CmsShell';
import { CmsNotice, apiErrorMessage } from '@/components/cms/shared/CmsNotice';
import { SERVICES_LIST } from '@/config/taxonomy';
import { BackendError } from '@/lib/backend/client';
import { getCaseStudy, toEditorData } from '@/lib/backend/caseStudies';

interface EditCaseStudyPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditCaseStudyPage({ params }: EditCaseStudyPageProps) {
  await requireAuthPage();
  const { id } = await params;

  let caseStudy;
  try {
    caseStudy = await getCaseStudy(id);
  } catch (error) {
    if (error instanceof BackendError && (error.status === 404 || error.status === 400)) notFound();
    return (
      <CmsShell>
        <CmsNotice tone="error" title="This case study could not be loaded" message={apiErrorMessage(error)} />
      </CmsShell>
    );
  }

  return (
    <ContentEditorShell
      id={id}
      initialData={toEditorData(caseStudy)}
      contentType="case-study"
      categories={[]}
      services={SERVICES_LIST}
    />
  );
}

export const dynamic = 'force-dynamic';
