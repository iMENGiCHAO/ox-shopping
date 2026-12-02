import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

describe("legacy New/Hot pseudo feature boundaries", () => {
  it("does not offer switches that falsely promise frontend badges", () => {
    const form = read("src/components/admin/product-form.tsx");
    expect(form).not.toContain("pf-isnew");
    expect(form).not.toContain("pf-ishot");
    expect(form).not.toContain("前台商品卡与详情页显示");
  });

  it("does not pass unused legacy flags into storefront card data", () => {
    const types = read("src/components/shop/types.ts");
    expect(types).not.toContain("isNew?: boolean");
    expect(types).not.toContain("isHot?: boolean");
    expect(types).not.toContain("isNew: p.isNew");
    expect(types).not.toContain("isHot: p.isHot");
  });
});
