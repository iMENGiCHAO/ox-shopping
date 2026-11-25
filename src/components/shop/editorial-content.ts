export interface EditorialProduct {
  id: string;
  slug: string;
  createdAt: Date;
}

export interface EditorialCategory {
  slug: string;
  homeSortOrder?: number | null;
  bannerImage?: string | null;
  image?: string | null;
  cardImage?: string | null;
}

const FALLBACK_HERO_IMAGE = "/images/editorial/cotton-tees-1200.avif";
const FALLBACK_SECOND_IMAGE = "/images/editorial/apparel-rack-1200.avif";

export function selectEditorialContent<T extends EditorialProduct, C extends EditorialCategory>(products: readonly T[], categories: readonly C[]) {
  const featured = [...products]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id))
    .slice(0, 8);
  const collections = categories
    .filter((category) => category.homeSortOrder != null)
    .sort((a, b) => (a.homeSortOrder ?? 0) - (b.homeSortOrder ?? 0) || a.slug.localeCompare(b.slug))
    .slice(0, 2)
    .map((category, index) => ({
      ...category,
      image: category.bannerImage || category.cardImage || category.image || (index === 0 ? FALLBACK_HERO_IMAGE : FALLBACK_SECOND_IMAGE),
    }));
  return {
    featured,
    collections,
    heroImage: collections[0]?.image || FALLBACK_HERO_IMAGE,
  };
}
