import { PendingFeaturePage, PENDING_ENDPOINTS } from '@/components/cms/shared/PendingFeaturePage';
import { CATEGORY_OPTIONS } from '@/lib/backend/categories';

export default function TaxonomyPage() {
  return (
    <PendingFeaturePage
      title="Categories are a fixed list for now"
      message={`The CMS API has no categories endpoint yet, so blog posts choose from a fixed list: ${CATEGORY_OPTIONS.map((c) => c.name).join(', ')}. Tags are free text on each post. Managing categories here needs these endpoints.`}
      endpoints={PENDING_ENDPOINTS.categories}
    />
  );
}

export const dynamic = 'force-dynamic';
