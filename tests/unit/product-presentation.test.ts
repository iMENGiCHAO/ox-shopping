import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

/** Task 3 静态断言：环境是 node（无 jsdom），与既有 editorial-home 测试同风格，
 *  以源码为对象验证 spec §5 PLP/PDP 的呈现层要求。 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");

/** 提取 CSS 中第一个含 selector 的规则块（selector..}），用于断言令牌作用域。 */
function cssRule(css: string, selector: string): string {
  const idx = css.indexOf(selector);
  if (idx === -1) return "";
  const open = css.indexOf("{", idx);
  const close = css.indexOf("}", open);
  return open === -1 || close === -1 ? "" : css.slice(idx, close + 1);
}

describe("editorial product presentation (Task 3)", () => {
  it("renders the real product count and the category description on collection listing", () => {
    const src = read("src/components/shop/collection-listing.tsx").replace(/\s+/g, " ");
    expect(src).toMatch(/"\{count\} products"/);
    expect(src).toContain("plp-meta");
    expect(src).toContain("description");
  });

  it("applies the editorial serif only to PLP/PDP page titles via scoped tokens", () => {
    const css = read("src/app/editorial.css");
    const plp = cssRule(css, "[data-editorial] .plp-shell h1");
    const pdp = cssRule(css, "[data-editorial] .pdp-shell h1");
    expect(plp).toContain("var(--editorial-serif)");
    expect(pdp).toContain("var(--editorial-serif)");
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
