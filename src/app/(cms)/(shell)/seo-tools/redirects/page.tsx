import { PendingFeaturePage, PENDING_ENDPOINTS } from '@/components/cms/shared/PendingFeaturePage';

export default function RedirectsPage() {
  return (
    <PendingFeaturePage
      title="Managing redirects is not available yet"
      message="The API already creates a 301 redirect automatically when a published blog's slug changes, and serves them to the website (/api/v1/public/redirects). Adding, editing or removing redirects by hand needs these endpoints."
      endpoints={PENDING_ENDPOINTS.redirects}
    />
  );
}

export const dynamic = 'force-dynamic';
