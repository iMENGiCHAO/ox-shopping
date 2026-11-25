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

export interface EditorialCollection extends EditorialCategory {
  image: string | null;
}

/* 首页 Hero 缺图回落：通用品牌编辑氛围图（alt 为泛称，不指向具体分类）。
   集合位无回落图——分类缺图必须显示中性块，绝不用固定氛围图冒充该分类
   （恢复旧首页裁定：bannerImage 属运营宽幅落地横幅，一律不进首页）。 */
const FALLBACK_HERO_IMAGE = "/images/editorial/cotton-tees-1200.avif";

export function selectEditorialContent<T extends EditorialProduct, C extends EditorialCategory>(products: readonly T[], categories: readonly C[]) {
  const featured = [...products]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id))
    .slice(0, 8);
  const collections = categories
    .filter((category) => category.homeSortOrder != null)
    .sort((a, b) => (a.homeSortOrder ?? 0) - (b.homeSortOrder ?? 0) || a.slug.localeCompare(b.slug))
    .slice(0, 2)
    .map((category) => ({
      ...category,
      /* Ruling（终审 Important-2）：bannerImage 是运营上传的宽幅落地横幅，
         进首页 4:3 框会重度裁切并覆盖运营布局；集合影像只认
         cardImage → image，缺图由渲染层画中性块。 */
      image: category.cardImage || category.image || null,
    }));
  return {
    featured,
    collections,
    heroImage: collections[0]?.image || FALLBACK_HERO_IMAGE,
  } satisfies { featured: T[]; collections: EditorialCollection[]; heroImage: string };
}
