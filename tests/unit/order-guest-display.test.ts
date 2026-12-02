import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

describe("guest customer display in admin order details", () => {
  it("uses the order contact email and recipient instead of a blank buyer", () => {
    const types = read("src/components/admin/types.ts");
    const drawer = read("src/components/admin/order-detail-drawer.tsx");
    expect(types).toContain("contactEmail?: string | null");
    expect(drawer).toContain("current.user?.email ?? current.contactEmail");
    expect(drawer).toContain("current.user?.name ?? address?.recipientName");
  });
});
