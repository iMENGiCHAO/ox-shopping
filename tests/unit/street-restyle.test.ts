import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const readSrc = (p: string) => readFileSync(path.join(root, p), "utf8");

/* 2026-11-27 大爷四轮裁决「太丑、一点不潮流时尚」。路线从文艺性冷淡
   彻底转向街头潮流 neo-brutalism：标杆 Departamento（酸黄+深黑巨型大字
   数字 zine）、React Bits 52.6k star / Aceternity / Magic UI 的动效手法。
   黑顶栏不动；IP 红线不动；reduced-motion 安全保持。 */
describe("streetwear brutalism restyle", () => {
  it("loads Space Grotesk display font via next/font", () => {
    const layout = readSrc("src/app/(shop)/layout.tsx");
    expect(layout).toContain("Space_Grotesk");
    expect(layout).toContain("next/font/google");
    const css = readSrc("src/app/editorial.css");
    expect(css).toContain("--font-space-grotesk");
  });

  it("introduces an acid token and paints the hero copy acid", () => {
    const css = readSrc("src/app/editorial.css");
    expect(css).toMatch(/--editorial-acid:\s*#d7ff3f/i);
    const hero = css.slice(css.indexOf(".editorial-hero-copy"));
    expect(hero.slice(0, 400)).toContain("var(--editorial-acid)");
  });

  it("turns the hero CTA into a solid ink block, uppercase", () => {
    const css = readSrc("src/app/editorial.css");
    const cta = css.slice(css.indexOf(".editorial-primary-link {"));
    expect(cta.slice(0, 500)).toMatch(/background:\s*var\(--editorial-ink\)/);
    expect(cta.slice(0, 500)).toMatch(/text-transform:\s*uppercase/);
  });

  it("flips the marquee to an ink band with acid separators", () => {
    const css = readSrc("src/app/editorial.css");
    const mq = css.slice(css.indexOf(".editorial-marquee {"));
    expect(mq.slice(0, 300)).toMatch(/background:\s*var\(--editorial-ink\)/);
    const item = css.slice(css.indexOf(".editorial-marquee-item {"));
    expect(item.slice(0, 400)).toContain("var(--editorial-canvas)");
    expect(item.slice(0, 400)).toMatch(/text-transform:\s*uppercase/);
  });

  it("adds a rotated NEW DROP sticker badge to the hero", () => {
    const home = readSrc("src/components/shop/editorial-home.tsx");
    expect(home).toContain("editorial-sticker");
    const css = readSrc("src/app/editorial.css");
    expect(css).toMatch(/\.editorial-sticker[^{]*\{[^}]*rotate\(-8deg\)/);
  });
});
