import React from 'react';
import { requireAuthPage } from '@/features/auth/require-auth';
import { ContentEditorShell } from '@/components/cms/editor/ContentEditorShell';
import { SERVICES_LIST } from '@/config/taxonomy';
import { CATEGORY_OPTIONS } from '@/lib/backend/categories';

export default async function NewBlogPage() {
  await requireAuthPage();

  return <ContentEditorShell contentType="blog" categories={CATEGORY_OPTIONS} services={SERVICES_LIST} />;
}

export const dynamic = 'force-dynamic';
