import { DEFAULT_CATEGORIES } from '../../config/taxonomy';

/**
 * The backend has no categories endpoint yet; a blog stores its category as a plain id string.
 * Until it does, the CMS offers the fixed list from config/taxonomy.ts, with the slug as the id.
 */
export interface CategoryOption {
  id: string;
  name: string;
}

const toSlug = (name: string) => name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const CATEGORY_OPTIONS: CategoryOption[] = DEFAULT_CATEGORIES.map((c) => ({ id: toSlug(c.name), name: c.name }));

/** Display name for a stored category id; ids from the old CMS that are not in the list show as-is. */
export function categoryName(id: string | null | undefined): string | null {
  if (!id) return null;
  return CATEGORY_OPTIONS.find((c) => c.id === id)?.name ?? id;
}
