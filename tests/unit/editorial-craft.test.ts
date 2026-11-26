import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const readSrc = (p: string) => readFileSync(path.join(root, p), "utf8");

/* 终审后工艺提升（大爷质疑"不是顶级 UI"后的诊断修复）：
   排版骨架已达 editorial 级，剩余硬伤是 older-design 残留 —— 纯黑顶栏、
   实心黑 CTA、玻璃拟态 cookie 条 —— 与暖白 editorial 语言冲突。
   本测试锁定 shop 作用域内的 editorial 化覆写。 */
/* 2026-11-26 注：原"顶栏改 editorial 暖白条"断言已按大爷裁决删除 ——
   顶栏必须与底栏一致黑（守卫见 tests/unit/shop-chrome-ruling.test.ts）。
   此处只保留两个真工艺项：Hero CTA text-link 与 cookie 禁玻璃拟态。 */
describe("editorial craft pass", () => {
  it("keeps the hero CTA an editorial text link, not a solid ink block", () => {
    const css = readSrc("src/app/editorial.css");
    const rule = css.slice(css.indexOf("[data-editorial] .editorial-primary-link {"));
    const body = rule.slice(0, rule.indexOf("}", 30) + 1);
    expect(body).not.toMatch(/background:\s*var\(--editorial-ink\)/);
    expect(body).toMatch(/border-bottom:\s*1px solid/);
  });

  it("drops the glassmorphism cookie bar (spec bans blur/glass surfaces)", () => {
    const src = readSrc("src/components/shop/cookie-consent.tsx");
    expect(src).not.toContain("backdrop-blur");
    expect(src).toContain("editorial-cookie-bar");
  });
});
