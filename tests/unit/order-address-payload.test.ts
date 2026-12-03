import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const source = readFileSync(
  path.resolve(__dirname, "../../src/components/admin/order-detail-drawer.tsx"),
  "utf8",
);

describe("admin order address payload", () => {
  it("keeps country and postalCode when saving an edited address", () => {
    expect(source).toContain("country: addrDraft.country");
    expect(source).toContain("postalCode: addrDraft.postalCode");
    expect(source).toContain("country: a?.country");
    expect(source).toContain("postalCode: a?.postalCode");
  });
});
