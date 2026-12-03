import React from 'react';
import { notFound } from 'next/navigation';
import { requireAuthPage } from '@/features/auth/require-auth';
import { ContentEditorShell } from '@/components/cms/editor/ContentEditorShell';
import { CmsShell } from '@/components/cms/layout/CmsShell';
import { CmsNotice, apiErrorMessage } from '@/components/cms/shared/CmsNotice';
import { SERVICES_LIST } from '@/config/taxonomy';
import { BackendError } from '@/lib/backend/client';
import { CATEGORY_OPTIONS } from '@/lib/backend/categories';
import { getBlog, toEditorData } from '@/lib/backend/blogs';

interface EditBlogPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditBlogPage({ params }: EditBlogPageProps) {
  await requireAuthPage();
  const { id } = await params;

  let blog;
  try {
    blog = await getBlog(id);
  } catch (error) {
    if (error instanceof BackendError && (error.status === 404 || error.status === 400)) notFound();
    return (
      <CmsShell>
        <CmsNotice tone="error" title="This blog post could not be loaded" message={apiErrorMessage(error)} />
      </CmsShell>
    );
  }

  return (
    <ContentEditorShell
      id={id}
      initialData={toEditorData(blog)}
      contentType="blog"
      categories={CATEGORY_OPTIONS}
      services={SERVICES_LIST}
    />
  );
}

export const dynamic = 'force-dynamic';
