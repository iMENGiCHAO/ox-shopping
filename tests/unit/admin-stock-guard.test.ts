import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

describe("admin product stock write guards", () => {
  it("never writes raw stock on spec-managed products via generic PUT", () => {
    const src = readFileSync(path.join(root, "src/app/api/admin/products/[id]/route.ts"), "utf8");
    // 通用 PUT 只在库内无任何规格时才允许直写 stock；规格商品走派生分支
    expect(src).toContain("fresh.variants.length === 0");
    expect(src).toContain("fresh.specStock === null");
    expect(src).toContain("stock: inputStock");
  });

  it("aggregates only active variants into product stock", () => {
    const src = readFileSync(path.join(root, "src/app/api/admin/products/route.ts"), "utf8");
    expect(src).toContain("v.isActive ? v.stock : 0");
  });
});
