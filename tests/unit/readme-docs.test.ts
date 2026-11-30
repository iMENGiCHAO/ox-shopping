import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "../..");
const readme = readFileSync(path.join(root, "README.md"), "utf8");

describe("README user journey", () => {
  it("puts a reproducible Docker demo before feature details", () => {
    const quickStart = readme.indexOf("## 5 分钟跑起来");
    const features = readme.indexOf("## 能做什么");
    expect(quickStart).toBeGreaterThan(0);
    expect(features).toBeGreaterThan(quickStart);
    expect(readme).toContain(
      "git clone -b editorial-luxury-ui https://github.com/iMENGiCHAO/ox-shopping.git",
    );
    expect(readme).toContain(
      "docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build",
    );
    expect(readme).toContain("Admin@123456");
  });

  it("documents real development, test, deployment and CI commands", () => {
    for (const text of [
      "npm run db:deploy",
      "npm run db:seed",
      "npm run test:unit",
      "npm run test:integration",
      "npm run test:e2e",
      'DATABASE_URL="postgresql://ecommerce:ecommerce@localhost:5432/ecommerce_test?schema=public"',
      "npm run smoke:docker",
      "9 个 CI 任务",
      "editorial-luxury-ui",
    ]) {
      expect(readme).toContain(text);
    }
    expect(readme).not.toContain("E2E（需要 dev 服务器 + 种子数据库）");
    expect(readme).not.toContain("推送到 `main` 自动执行");
  });

  it("states production and third-party asset limits explicitly", () => {
    expect(readme).toContain("演示不等于生产");
    expect(readme).toContain("STRIPE_WEBHOOK_SECRET");
    expect(readme).toContain("没有顶层 `LICENSE`");
    expect(readme).toContain("NOTICE.md");
  });

  it("keeps every local Markdown link and image target present", () => {
    const targets = [...readme.matchAll(/!?(?:\[[^\]]*\])\(([^)]+)\)/g)]
      .map((match) => match[1]?.trim() ?? "")
      .filter((target) => !/^(https?:|mailto:|#)/.test(target));
    expect(targets.length).toBeGreaterThan(10);
    for (const target of targets) {
      const file = target.split("#")[0] ?? "";
      expect(file.length).toBeGreaterThan(0);
      expect(existsSync(path.join(root, file)), `missing README target: ${target}`).toBe(true);
    }
  });
});
