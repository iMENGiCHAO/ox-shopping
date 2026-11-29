import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { demoCollections } from "../../prisma/demo-collections";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const readSrc = (p: string) => readFileSync(path.join(root, p), "utf8");

/* 2026-11-27 大爷最终参照物：shop.x.com —— 项目本来的复刻母站。
   原站实测：Helvetica/Arial 系统无衬线、纯白底、h1 品牌名 30px/700、
   首页即 All Products 实物图网格。editorial 改造层（hero/marquee/sticker/
   酸色/Space Grotesk/大字标题）整体回撤，恢复项目原初的黑白极简复刻。 */
describe("shop.x.com alignment (user final reference)", () => {
  it("uses the exact xAI collection banner with its own presentation mode", () => {
    const listing = readSrc("src/components/shop/collection-listing.tsx");
    expect(listing).toContain("collectionHeroPresentation(categorySlug)");
    const essentials = demoCollections.find(
      (collection) => collection.slug === "ox-essentials-collection",
    );
    expect(essentials?.bannerImage).toBe("/images/reference/ox-essentials-landing.png");
  });

  it("does not invent Mens or Womens hero banners absent from the reference", () => {
    for (const slug of ["mens", "womens"]) {
      expect(
        demoCollections.find((collection) => collection.slug === slug)?.bannerImage,
      ).toBeUndefined();
    }
    const migration = readSrc(
      "prisma/migrations/20261129061000_align_collection_banner_matrix/migration.sql",
    );
    expect(migration).toContain('"bannerImage" = NULL');
    expect(migration).toContain("/images/editorial/banner-mens.webp");
    expect(migration).toContain("/images/editorial/banner-womens.webp");
  });

  it("home is a plain All Products grid, no editorial hero/marquee/sticker", () => {
    const page = readSrc("src/app/(shop)/page.tsx");
    expect(page).not.toContain("EditorialHome");
    expect(page).toContain("All Products");
    expect(page).toContain('className="grid grid-cols-2"');
    expect(page).toContain('variant="home"');
    expect(page).toContain("Shop All");
    const home = path.join(root, "src/components/shop/editorial-home.tsx");
    expect(existsSync(home)).toBe(false);
  });

  it("drops display-font experiments and acid/sticker/marquee css", () => {
    const layout = readSrc("src/app/(shop)/layout.tsx");
    expect(layout).not.toContain("Space_Grotesk");
    const css = readSrc("src/app/editorial.css");
    expect(css).not.toContain("--editorial-acid");
    expect(css).not.toContain(".editorial-sticker");
    expect(css).not.toContain(".editorial-marquee");
    expect(css).not.toContain("Space Grotesk");
    expect(css).not.toContain(".editorial-hero");
  });

  it("product cards lose the brutalist border class", () => {
    const card = readSrc("src/components/shop/product-card.tsx");
    expect(card).not.toContain("editorial-product-card");
  });

  it("uses the exact current reference heroes instead of substitute product cards", () => {
    const bySlug = new Map(demoCollections.map((collection) => [collection.slug, collection]));
    expect(bySlug.get("ox-collection")?.image).toBe("/images/reference/home-ox-collection.jpg");
    expect(bySlug.get("ox-essentials-collection")?.image).toBe(
      "/images/reference/home-ox-essentials-collection.jpg",
    );
    expect(bySlug.get("ox-collection")?.bannerImage).toBe(
      "/images/reference/ox-collection-landing.png",
    );
  });

  it("pins every reference image to its original URL and exact downloaded bytes", () => {
    const manifest = JSON.parse(readSrc("public/images/reference/manifest.json")) as {
      assets: { path: string; sourceUrl: string; sha256: string }[];
    };
    const expectedSources = [
      "X_Model_v4.jpg",
      "xAI_Model.png",
      "X_Brand_Merchstore_Landingpage-Crop.png",
      "Rectangle_9.png",
    ];
    expect(manifest.assets).toHaveLength(expectedSources.length);
    for (const [index, asset] of manifest.assets.entries()) {
      expect(asset.sourceUrl).toContain(expectedSources[index]);
      const bytes = readFileSync(path.join(root, "public", asset.path));
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(asset.sha256);
    }
  });

  it("backfills only the old demo mappings in existing databases", () => {
    const migration = readSrc(
      "prisma/migrations/20261129040000_align_reference_images/migration.sql",
    );
    expect(migration).toContain("home-ox-collection.jpg");
    expect(migration).toContain("home-ox-essentials-collection.jpg");
    expect(migration).toContain("ox-collection-landing.png");
    expect(migration).toContain("\"image\" = '/images/products/ox-core-crewneck/1.webp'");
    expect(migration).toContain("\"image\" = '/images/products/ox-rugby-shirt/1.webp'");
    expect(migration).toContain("\"bannerImage\" = '/images/editorial/banner-ox-collection.webp'");
    const essentialsMigration = readSrc(
      "prisma/migrations/20261129060000_align_xai_collection_banner/migration.sql",
    );
    expect(essentialsMigration).toContain("ox-essentials-landing.png");
    expect(essentialsMigration).toContain(
      "\"bannerImage\" = '/images/editorial/banner-ox-essentials-collection.webp'",
    );
  });

  it("prevents active homepage slot collisions at both API and database layers", () => {
    const migration = readSrc(
      "prisma/migrations/20261129050000_category_home_slot_integrity/migration.sql",
    );
    expect(migration).toContain("categories_active_home_slot_key");
    expect(migration).toContain("categories_home_sort_order_check");
    expect(readSrc("src/app/api/admin/categories/route.ts")).toContain("首页横幅位置");
    expect(readSrc("src/app/api/admin/categories/[id]/route.ts")).toContain("首页横幅位置");
  });

  it("restores real product photography with demo-tile fallback", () => {
    const catalog = readSrc("prisma/demo-catalog.ts");
    expect(catalog).toContain("/images/products/");
    // 有实拍目录的 slug 用实拍，无实拍的（如部分 kids）回退中性 demo 卡
    expect(catalog).toMatch(/readdirSync|existsSync/);
  });
});
