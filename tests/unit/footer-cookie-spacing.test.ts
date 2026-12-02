import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const css = readFileSync(path.resolve(__dirname, "../../src/app/globals.css"), "utf8");

describe("cookie banner spacing below the shop footer", () => {
  it("uses an ink-colored compensation band instead of a white gap", () => {
    expect(css).toContain("body.has-cookie-banner [data-shop-root]::after");
    expect(css).toContain("background: hsl(var(--ink))");
    expect(css).not.toMatch(/body\.has-cookie-banner \[data-shop-root\]\s*\{\s*padding-bottom/);
  });
});
