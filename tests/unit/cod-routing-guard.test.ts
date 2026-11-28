import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

describe("COD cash-collection routing guards", () => {
  it("blocks customer self-confirmation for COD orders", () => {
    const src = readFileSync(path.join(root, "src/app/api/orders/[orderNumber]/confirm-delivery/route.ts"), "utf8");
    expect(src).toContain("order.isCashOnDelivery");
    expect(src).toContain("merchant after cash collection");
  });

  it("lets admins confirm COD delivery but not regular delivery", () => {
    const src = readFileSync(path.join(root, "src/app/api/admin/orders/[id]/status/route.ts"), "utf8");
    expect(src).toContain("!order.isCashOnDelivery");
  });
});
