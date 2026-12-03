import { PendingFeaturePage, PENDING_ENDPOINTS } from '@/components/cms/shared/PendingFeaturePage';

export default function ApiKeysPage() {
  return (
    <PendingFeaturePage
      title="API keys are not available yet"
      message="Keys for reading the public content API are not managed by the CMS API yet."
      endpoints={PENDING_ENDPOINTS.apiKeys}
    />
  );
}

export const dynamic = 'force-dynamic';
