import { describe, expect, it } from "vitest";
import { gotoRequired } from "../../scripts/qa/lib/navigation.mjs";

describe("reference navigation fail-closed guard", () => {
  it("rejects HTTP 500 instead of treating an error page as an empty collection", async () => {
    const page = { goto: async () => ({ status: () => 500 }) };
    await expect(
      gotoRequired(page, "https://shop.x.com/collections/mens", {
        waitUntil: "domcontentloaded",
      }),
    ).rejects.toThrow("HTTP 500");
  });
});
