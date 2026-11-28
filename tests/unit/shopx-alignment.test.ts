import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const readSrc = (p: string) => readFileSync(path.join(root, p), "utf8");

/* 2026-11-27 大爷最终参照物：shop.x.com —— 项目本来的复刻母站。
   原站实测：Helvetica/Arial 系统无衬线、纯白底、h1 品牌名 30px/700、
   首页即 All Products 实物图网格。editorial 改造层（hero/marquee/sticker/
   酸色/Space Grotesk/大字标题）整体回撤，恢复项目原初的黑白极简复刻。 */
describe("shop.x.com alignment (user final reference)", () => {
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

  it("uses licensed photography instead of pale demo cards for collections", () => {
    const collections = readSrc("prisma/demo-collections.ts");
    expect(collections).not.toContain("/images/demo/");
    expect(collections).toContain("/images/editorial/");
  });

  it("restores real product photography with demo-tile fallback", () => {
    const catalog = readSrc("prisma/demo-catalog.ts");
    expect(catalog).toContain("/images/products/");
    // 有实拍目录的 slug 用实拍，无实拍的（如部分 kids）回退中性 demo 卡
    expect(catalog).toMatch(/readdirSync|existsSync/);
  });
});
