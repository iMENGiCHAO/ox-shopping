import { describe, expect, it } from "vitest";
import { collectionHeroPresentation } from "@/components/shop/collection-hero";

describe("collection hero reference presentation", () => {
  it("uses the transparent 1440:401 hero only for the xAI-equivalent collection", () => {
    expect(collectionHeroPresentation("ox-essentials-collection")).toEqual({
      transparentHeader: true,
      aspectClass: "aspect-[1440/401]",
    });
  });

  it("keeps the X collection below the solid header at 1920:550", () => {
    expect(collectionHeroPresentation("ox-collection")).toEqual({
      transparentHeader: false,
      aspectClass: "aspect-[1920/550]",
    });
  });

  it("keeps other merchant banners below the solid header", () => {
    expect(collectionHeroPresentation("mens").transparentHeader).toBe(false);
  });
});
