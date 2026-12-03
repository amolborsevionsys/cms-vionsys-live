import React from 'react';
import { requireAuthPage } from '@/features/auth/require-auth';
import { CmsShell } from '@/components/cms/layout/CmsShell';
import { CmsNotice } from './CmsNotice';

interface PendingFeaturePageProps {
  title: string;
  message: string;
  endpoints: string[];
}

/** A CMS page whose data the backend API cannot provide yet. */
export async function PendingFeaturePage({ title, message, endpoints }: PendingFeaturePageProps) {
  await requireAuthPage();
  return (
    <CmsShell>
      <CmsNotice tone="pending" title={title} message={message} endpoints={endpoints} />
    </CmsShell>
  );
}

/** Endpoints the backend needs for each pending CMS area (kept in one place for the gap list). */
export const PENDING_ENDPOINTS = {
  redirects: ['GET    /api/v1/redirects', 'POST   /api/v1/redirects', 'PATCH  /api/v1/redirects/:redirectId', 'DELETE /api/v1/redirects/:redirectId'],
  apiKeys: ['GET    /api/v1/api-keys', 'POST   /api/v1/api-keys', 'DELETE /api/v1/api-keys/:apiKeyId'],
  categories: ['GET    /api/v1/categories', 'POST   /api/v1/categories', 'PATCH  /api/v1/categories/:categoryId', 'DELETE /api/v1/categories/:categoryId'],
};
