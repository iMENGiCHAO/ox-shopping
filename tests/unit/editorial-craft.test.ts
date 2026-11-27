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
   2026-11-27 再注：CTA text-link 断言亦按潮流裁决删除（实心黑块由
   tests/unit/street-restyle.test.ts 接管锁定），此处只留 cookie 禁玻璃拟态。 */
describe("editorial craft pass", () => {

  it("drops the glassmorphism cookie bar (spec bans blur/glass surfaces)", () => {
    const src = readSrc("src/components/shop/cookie-consent.tsx");
    expect(src).not.toContain("backdrop-blur");
    expect(src).toContain("editorial-cookie-bar");
  });
});
