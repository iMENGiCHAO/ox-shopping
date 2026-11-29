import { describe, expect, it } from "vitest";
import { chromium } from "@playwright/test";
import { gotoRequired } from "../../scripts/qa/lib/navigation.mjs";

describe("reference navigation fail-closed guard", () => {
  it("rejects HTTP 500 instead of treating an error page as an empty collection", async () => {
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.route("**/collections/mens", (route) =>
        route.fulfill({ status: 500, contentType: "text/html", body: "<main></main>" }),
      );
      await expect(
        gotoRequired(page, "https://shop.x.com/collections/mens", {
          waitUntil: "domcontentloaded",
        }),
      ).rejects.toThrow("HTTP 500");
    } finally {
      await browser.close();
    }
  });
});
