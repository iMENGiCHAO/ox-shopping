import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");

describe("browser QA cannot report success after failed or skipped coverage", () => {
  it.each(["qa-a11y.mjs", "qa-mobile.mjs", "qa-links.mjs", "qa-sweep.mjs"])(
    "%s exits unsuccessfully when its failure ledger is non-empty",
    (file) => {
      expect(read(`scripts/qa/${file}`)).toContain("process.exitCode = 1");
    },
  );

  it("layout records missing PDP and admin coverage as failed assertions", () => {
    const source = read("scripts/qa/qa-layout.mjs");
    expect(source).toContain('check("PDP 商品覆盖"');
    expect(source).toContain('check("admin 登录覆盖"');
  });

  it.each(["qa-a11y.mjs", "qa-mobile.mjs", "qa-sweep.mjs"])(
    "%s uses a live product instead of a retired hard-coded slug",
    (file) => {
      const source = read(`scripts/qa/${file}`);
      expect(source).not.toContain("macrohard-remove-before-flight-keychain");
      expect(source).toContain("/api/products?pageSize=50");
    },
  );

  it("links rejects unsuccessful seed HTTP responses", () => {
    expect(read("scripts/qa/qa-links.mjs")).toContain("response.status()");
  });
});
