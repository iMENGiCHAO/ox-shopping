import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "../..");
const readme = readFileSync(path.join(root, "README.md"), "utf8");

describe("README visual onboarding", () => {
  it("shows real storefront and admin workspaces", () => {
    for (const target of [
      "docs/screenshots/home-hero.png",
      "docs/screenshots/admin/dashboard.png",
      "docs/screenshots/admin/products.png",
      "docs/screenshots/admin/orders.png",
      "docs/screenshots/admin/payment-channels.png",
    ]) {
      expect(readme).toContain(target);
      expect(existsSync(path.join(root, target)), `missing visual: ${target}`).toBe(true);
    }
    expect(readme).toContain("后台实拍");
  });

  it("includes order and production diagrams renderable by GitHub", () => {
    expect(readme.match(/```mermaid/g)?.length).toBeGreaterThanOrEqual(2);
    expect(readme).toContain("选购规格");
    expect(readme).toContain("生产部署架构");
    expect(readme).toContain("Nginx");
  });

  it("provides a visual table of contents and role-based next steps", () => {
    expect(readme).toContain("## 快速导航");
    expect(readme).toContain("第一次使用");
    expect(readme).toContain("我要开发");
    expect(readme).toContain("我要部署");
  });
});
