import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const readSrc = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("selectEditorialContent", () => {
  const products = Array.from({ length: 10 }, (_, i) => ({
    id: `p${i}`,
    slug: `product-${i}`,
    name: `Product ${i}`,
    nameEn: `Product ${i}`,
    createdAt: new Date(`2026-01-${String(i + 1).padStart(2, "0")}`),
  }));
  const categories = [
    { slug: "second", name: "Second", nameEn: "Second", homeSortOrder: 2, bannerImage: null, cardImage: "/images/second-card.avif" },
    { slug: "hidden", name: "Hidden", nameEn: "Hidden", homeSortOrder: null, bannerImage: null },
    { slug: "first", name: "First", nameEn: "First", homeSortOrder: 1, bannerImage: "/images/custom-wide-banner.avif", cardImage: null, image: "/images/first-image.avif" },
  ];

  it("selects the newest eight products and two DB-ordered collections", async () => {
    const { selectEditorialContent } = await import("@/components/shop/editorial-content");
    const result = selectEditorialContent(products, categories);
    expect(result.featured.map((p) => p.id)).toEqual(["p9", "p8", "p7", "p6", "p5", "p4", "p3", "p2"]);
    expect(result.collections.map((c) => c.slug)).toEqual(["first", "second"]);
    /* Ruling（审查 Important-2，恢复旧首页裁定）：bannerImage 是运营上传的
       宽幅落地页横幅（≈3.49:1），进首页 4:3 框会重度裁切并覆盖运营布局，
       一律不进首页；集合影像只认 cardImage → image，缺图渲染中性块。 */
    expect(result.collections[0]!.image).toBe("/images/first-image.avif");
    expect(result.collections[1]!.image).toBe("/images/second-card.avif");
  });

  it("never uses bannerImage for homepage collections and returns null when image-less", async () => {
    const { selectEditorialContent } = await import("@/components/shop/editorial-content");
    const result = selectEditorialContent([], [
      { slug: "wide", name: "Wide", homeSortOrder: 1, bannerImage: "/images/wide-banner.avif", cardImage: null, image: null },
    ]);
    expect(result.collections[0]!.image).toBeNull();
    expect(result.heroImage).toMatch(/^\/images\/editorial\//);
  });

  it("returns safe editorial fallbacks for empty or image-less content", async () => {
    const { selectEditorialContent } = await import("@/components/shop/editorial-content");
    const result = selectEditorialContent([], []);
    expect(result.featured).toEqual([]);
    expect(result.collections).toEqual([]);
    expect(result.heroImage).toMatch(/^\/images\/editorial\//);
    expect(result.heroImage.length).toBeGreaterThan(0);
  });

  it("renders exactly one h1 on the homepage (hero display, not a duplicate sr-only title)", () => {
    const page = readSrc("src/app/(shop)/page.tsx");
    expect(page, "homepage wrapper must not add its own h1").not.toContain("<h1");
    const home = readSrc("src/components/shop/editorial-home.tsx");
    expect((home.match(/<h1/g) ?? []).length, "editorial hero provides the single h1").toBe(1);
  });
});
