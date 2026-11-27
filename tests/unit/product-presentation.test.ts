import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

/** Task 3 静态断言：环境是 node（无 jsdom），与既有 editorial-home 测试同风格，
 *  以源码为对象验证 spec §5 PLP/PDP 的呈现层要求。 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("editorial product presentation (Task 3)", () => {
  it("renders the real product count and the category description on collection listing", () => {
    const src = read("src/components/shop/collection-listing.tsx").replace(/\s+/g, " ");
    expect(src).toMatch(/"\{count\} products"/);
    expect(src).toContain("plp-meta");
    expect(src).toContain("description");
  });

  it("leaves PLP/PDP titles on the native shop.x.com typography", () => {
    const css = read("src/app/editorial.css");
    expect(css).not.toContain(".plp-shell h1");
    expect(css).not.toContain(".pdp-shell h1");
  });

  it("registers the zh translation for the product count line", () => {
    const dict = read("src/lib/shop-i18n.ts");
    expect(dict).toContain('"{count} products"');
  });

  it("keeps editorial imagery out of product cards so SKU photography stays honest", () => {
    const card = read("src/components/shop/product-card.tsx");
    expect(card).not.toContain("/images/editorial");
    expect(card).toContain("alt={productName}");
  });

  it("keeps PLP free of pseudo-controls and PDP layout, sticky and touch targets intact", () => {
    const listing = read("src/components/shop/collection-listing.tsx");
    expect(listing).not.toMatch(/<select|data-sort|<form/);
    const pdp = read("src/app/(shop)/products/[slug]/page.tsx");
    expect(pdp).toContain("pdp-grid");
    expect(pdp).toContain("min-[1000px]:sticky");
    const buy = read("src/components/shop/buy-panel.tsx");
    expect(buy).toContain("h-[46px]");
    const gallery = read("src/components/shop/gallery.tsx");
    expect(gallery).toContain("lg:sticky");
    expect(gallery).toContain('e.key === "ArrowRight"');
  });
});
