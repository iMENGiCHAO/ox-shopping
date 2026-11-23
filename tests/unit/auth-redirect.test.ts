import { describe, expect, it } from "vitest";

describe("safeInternalNext", () => {
  const site = "https://shop.example.com";

  it.each([
    "/\\evil.example",
    "//evil.example",
    "https://evil.example/phish",
    "javascript:alert(1)",
    "/account\\@evil.example",
    "/account\n@evil.example",
    "/account\u0000@evil.example",
  ])("rejects open redirect or control input: %s", async (raw) => {
    const { safeInternalNext } = await import("@/lib/safe-redirect");
    expect(safeInternalNext(raw, site)).toBe("/");
  });

  it("keeps internal path, query and hash", async () => {
    const { safeInternalNext } = await import("@/lib/safe-redirect");
    expect(safeInternalNext("/account/orders?tab=paid#receipt", site)).toBe(
      "/account/orders?tab=paid#receipt",
    );
    expect(safeInternalNext("https://shop.example.com/account/orders?tab=paid#receipt", site)).toBe(
      "/account/orders?tab=paid#receipt",
    );
  });

  it("falls back for empty input", async () => {
    const { safeInternalNext } = await import("@/lib/safe-redirect");
    expect(safeInternalNext(undefined, site)).toBe("/");
    expect(safeInternalNext("", site)).toBe("/");
  });
});
