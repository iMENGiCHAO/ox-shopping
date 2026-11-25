import { describe, expect, it } from "vitest";

describe("selectEditorialContent", () => {
  const products = Array.from({ length: 10 }, (_, i) => ({
    id: `p${i}`,
    slug: `product-${i}`,
    name: `Product ${i}`,
    nameEn: `Product ${i}`,
    createdAt: new Date(`2026-01-${String(i + 1).padStart(2, "0")}`),
  }));
  const categories = [
    { slug: "second", name: "Second", nameEn: "Second", homeSortOrder: 2, bannerImage: null },
    { slug: "hidden", name: "Hidden", nameEn: "Hidden", homeSortOrder: null, bannerImage: null },
    { slug: "first", name: "First", nameEn: "First", homeSortOrder: 1, bannerImage: "/images/custom.avif" },
  ];

  it("selects the newest eight products and two DB-ordered collections", async () => {
    const { selectEditorialContent } = await import("@/components/shop/editorial-content");
    const result = selectEditorialContent(products, categories);
    expect(result.featured.map((p) => p.id)).toEqual(["p9", "p8", "p7", "p6", "p5", "p4", "p3", "p2"]);
    expect(result.collections.map((c) => c.slug)).toEqual(["first", "second"]);
    expect(result.collections[0]!.image).toBe("/images/custom.avif");
    expect(result.collections[1]!.image).toMatch(/^\/images\/editorial\//);
  });

  it("returns safe editorial fallbacks for empty or image-less content", async () => {
    const { selectEditorialContent } = await import("@/components/shop/editorial-content");
    const result = selectEditorialContent([], []);
    expect(result.featured).toEqual([]);
    expect(result.collections).toEqual([]);
    expect(result.heroImage).toMatch(/^\/images\/editorial\//);
    expect(result.heroImage.length).toBeGreaterThan(0);
  });
});
