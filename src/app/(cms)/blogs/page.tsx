import React from 'react';
import { requireAuthPage } from '@/features/auth/require-auth';
import { CmsShell } from '@/components/cms/layout/CmsShell';
import { BlogListTable } from '@/components/cms/shared/BlogListTable';
import { CmsNotice, apiErrorMessage } from '@/components/cms/shared/CmsNotice';
import { parseStatusParam } from '@/lib/list-filters';
import { listBlogs, toListItem } from '@/lib/backend/blogs';

interface BlogsListPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function BlogsListPage({ searchParams }: BlogsListPageProps) {
  await requireAuthPage();
  const { status } = await searchParams;

  let posts;
  try {
    posts = (await listBlogs())
      .map(toListItem)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch (error) {
    return (
      <CmsShell>
        <CmsNotice tone="error" title="Blog posts could not be loaded" message={apiErrorMessage(error)} />
      </CmsShell>
    );
  }

  return (
    <CmsShell>
      <BlogListTable posts={posts} initialStatus={parseStatusParam(status)} />
    </CmsShell>
  );
}

export const dynamic = 'force-dynamic';
