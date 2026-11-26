import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const readSrc = (p: string) => readFileSync(path.join(root, p), "utf8");

/* 2026-11-27 大爷裁决「太土了」后的获奖排版驱动升级（A 路线，无 IP 风险）。
   标杆：OUTFIT®（Awwwards SOTD，排版驱动）/ Zentry 风滚动动效 / 2026 奢侈趋势
   （大胆极简 = 干净结构 + 一个大胆动作）。四件事：超大字 Hero、滚动渐现、
   品牌 marquee、集合错位。全部尊重 prefers-reduced-motion，黑顶栏不动。 */
describe("award-tier typography and motion pass", () => {
  it("scales the hero display to an oversized editorial statement", () => {
    const css = readSrc("src/app/editorial.css");
    const rule = css.slice(css.indexOf(".editorial-display"));
    expect(rule.slice(0, 500)).toMatch(/font-size:\s*clamp\([^)]*vw/);
    expect(rule.slice(0, 500)).toMatch(/letter-spacing:\s*-0\.0/);
  });

  it("ships a brand marquee band with reduced-motion stop", () => {
    const css = readSrc("src/app/editorial.css");
    expect(css).toContain(".editorial-marquee");
    expect(css).toMatch(/@keyframes\s+editorial-marquee/);
    const rm = css.slice(css.indexOf("prefers-reduced-motion"));
    expect(rm).toContain("editorial-marquee");
    const home = readSrc("src/components/shop/editorial-home.tsx");
    expect(home).toContain("editorial-marquee");
  });

  it("reveals sections on scroll via IntersectionObserver, motion-safe", () => {
    const p = path.join(root, "src/components/shop/editorial-reveal.tsx");
    expect(existsSync(p)).toBe(true);
    const src = readFileSync(p, "utf8");
    expect(src).toContain("use client");
    expect(src).toContain("IntersectionObserver");
    expect(src).toContain("prefers-reduced-motion");
    const home = readSrc("src/components/shop/editorial-home.tsx");
    expect(home).toContain("EditorialReveal");
    const css = readSrc("src/app/editorial.css");
    expect(css).toContain(".editorial-reveal");
  });

  it("offsets even collection cards for an editorial broken grid", () => {
    const css = readSrc("src/app/editorial.css");
    expect(css).toMatch(/\.editorial-collection-card:nth-child\(even\)[^{]*\{[^}]*margin-top/);
  });
});
