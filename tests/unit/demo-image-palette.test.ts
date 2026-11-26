import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const readSrc = (p: string) => readFileSync(path.join(root, p), "utf8");

/* 大爷诊断颜色不协调的修复守卫：病灶是 demo 商品图按色环分配随机色相
   （淡紫/淡蓝/绿散布在暖白画布上）+ banner 冷蓝紫渐变 + hero-media 冷蓝灰底。
   对齐 SSENSE 式单色理念：单一暖灰阶、微妙明度差、无渐变、无大字报。 */
describe("demo imagery palette coordination", () => {
  it("keeps editorial.css free of cold blue-grey media surfaces", () => {
    const css = readSrc("src/app/editorial.css");
    expect(css).not.toContain("#e8eceb");
    expect(css).toContain("#ebe8e0");
  });

  it("restores the generator with a single warm monochrome ramp", () => {
    const p = path.join(root, "scripts/gen-demo-images.mjs");
    expect(existsSync(p)).toBe(true);
    const src = readFileSync(process.cwd() + "/scripts/gen-demo-images.mjs", "utf8");
    expect(src).not.toMatch(/[*] 360|linearGradient/);
    expect(src).not.toMatch(/215, 30%|280, 26%/);
    expect(src).toMatch(/WARM_RAMP/);
    expect(src).toMatch(/font-size=.{0,2}120.{0,2}/);
    expect(src).not.toMatch(/font-size=.{0,2}300.{0,2}/);
  });
});
