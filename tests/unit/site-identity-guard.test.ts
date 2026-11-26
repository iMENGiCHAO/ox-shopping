import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BANNED = "\u661f\u8fb0"; // 旧品牌名，连注释都不许出现

/* 2026-11-26 大爷在网页上亲眼看到旧品牌名（site_settings.siteName 历史脏值）。
   全站渲染的 title/页脚/邮件/SEO 都由这里出——本守卫锁死：
   ① 源码（src+prisma+tests）零旧名；② seed 只允许 Ox Shopping；
   ③ 线上库值以 e2e DB 复核为准（见 e2e/site-identity.spec.ts）。 */
function walk(dir: string, acc: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    if (e === "node_modules" || e === ".git" || e === ".next" || e === "dist") continue;
    const p = path.join(dir, e);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (/\.(ts|tsx|mjs|cjs|json|css|md)$/.test(e)) acc.push(p);
  }
  return acc;
}

describe("banned legacy site name never appears anywhere", () => {
  it("has zero legacy name in src/prisma/tests", () => {
    const files = [
      ...walk(path.join(root, "src")),
      ...walk(path.join(root, "prisma")),
      ...walk(path.join(root, "tests")),
    ];
    const hits = files.filter((f) => readFileSync(f, "utf8").includes(BANNED));
    expect(hits.map((h) => path.relative(root, h))).toEqual([]);
  });

  it("seeds siteName as Ox Shopping only", () => {
    const seed = readFileSync(path.join(root, "prisma/seed.ts"), "utf8");
    const matches = seed.match(/siteName:\s*"[^"]*"/g) ?? [];
    expect(matches.length).toBeGreaterThan(0);
    for (const m of matches) expect(m).toContain("Ox Shopping");
  });
});
