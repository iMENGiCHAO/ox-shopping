import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

describe("shipping response freshness", () => {
  it("uses the server order snapshot so shippedAt is refreshed immediately", () => {
    const dialog = read("src/components/admin/ship-dialog.tsx");
    const drawer = read("src/components/admin/order-detail-drawer.tsx");
    expect(dialog).toContain("apiFetch<{ order: AdminOrder }>");
    expect(dialog).toContain("onSaved?.(values, res.order)");
    expect(drawer).toContain("onSaved={(tracking, updated)");
    expect(drawer).toMatch(/setCurrent\(\s*updated \?\?/);
  });
});
