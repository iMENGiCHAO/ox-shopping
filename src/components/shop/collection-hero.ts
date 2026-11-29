export interface CollectionHeroPresentation {
  transparentHeader: boolean;
  aspectClass: string;
}

/** Current shop.x.com collection-specific hero geometry, measured on 2026-11-29. */
export function collectionHeroPresentation(categorySlug: string): CollectionHeroPresentation {
  if (categorySlug === "ox-essentials-collection") {
    return { transparentHeader: true, aspectClass: "aspect-[1440/401]" };
  }
  if (categorySlug === "ox-collection") {
    return { transparentHeader: false, aspectClass: "aspect-[1920/550]" };
  }
  return { transparentHeader: false, aspectClass: "aspect-[3.49/1]" };
}
