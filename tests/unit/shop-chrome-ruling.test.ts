import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const readSrc = (p: string) => readFileSync(path.join(root, p), "utf8");

/* 2026-11-26 大爷裁决：顶栏与底栏必须一致黑（bg-ink）。梦哥上轮擅自把顶栏
   改暖白画布是越权——已撤回。本守卫锁死：editorial.css 不得再出现顶栏覆盖，
   底栏本来就是 bg-ink 一行未动。cookie 横幅（非页脚）的 canvas+发丝线保留。 */
describe("shop chrome color ruling", () => {
  it("keeps the header ink-black, same as footer", () => {
    const css = readSrc("src/app/editorial.css");
    expect(css).not.toContain("[data-editorial] header {");
    expect(css).not.toContain("filter: invert(1)");
    const header = readSrc("src/components/shop/header.tsx");
    const footer = readSrc("src/components/shop/footer.tsx");
    expect(header).toContain("bg-ink text-ink-foreground");
    expect(footer).toContain("bg-ink text-ink-foreground");
  });

  it("keeps the cookie bar editorial (blur banned by spec)", () => {
    const css = readSrc("src/app/editorial.css");
    expect(css).toContain("[data-editorial] .editorial-cookie-bar");
    const cookie = readSrc("src/components/shop/cookie-consent.tsx");
    expect(cookie).not.toContain("backdrop-blur");
  });
});
