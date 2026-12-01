import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

import { assertSafeTestDatabaseUrl, shouldInitializeDatabase } from "../helpers/global-setup";

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    product: { findMany },
  },
}));
vi.mock("@/lib/api", () => ({
  apiHandler: (handler: unknown) => handler,
  json: (data: unknown) => Response.json({ data }),
  searchParam: (params: URLSearchParams, key: string) => params.get(key),
}));

import { GET as previewGuestCart } from "@/app/api/cart/preview/route";

describe("commercial hardening · test database entry gate", () => {
  it.each([
    "postgresql://postgres@localhost:5432/ecommerce_test?schema=public",
    "postgres://postgres@db.internal:5432/ox_test?schema=public&sslmode=require",
  ])("accepts an unambiguous PostgreSQL *_test URL: %s", (url) => {
    expect(assertSafeTestDatabaseUrl(url)).toBe(url);
  });

  it.each([
    undefined,
    "",
    "postgresql://postgres@localhost:5432/ecommerce",
    "postgresql://postgres@localhost:5432/ecommerce_test_backup",
    "postgresql://postgres@localhost:5432/production_test/orders",
    "mysql://root@localhost:3306/ecommerce_test",
    "not-a-url",
    "postgresql://postgres@localhost:5432/ecommerce_test%2Farchive",
    " postgresql://postgres@localhost:5432/ecommerce_test",
  ])("fails closed for a missing or non-test database URL", (url) => {
    expect(() => assertSafeTestDatabaseUrl(url)).toThrow(/global-setup|refusing/i);
  });

  it("never attaches DB setup for a unit-only CLI selection", () => {
    expect(shouldInitializeDatabase(["node", "vitest.mjs", "run", "tests/unit"])).toBe(false);
    expect(
      shouldInitializeDatabase([
        "node",
        "vitest.mjs",
        "run",
        "tests/unit/commercial-hardening.test.ts",
      ]),
    ).toBe(false);
  });

  it("keeps DB setup enabled for integration and unqualified selections", () => {
    expect(shouldInitializeDatabase(["node", "vitest.mjs", "run", "tests/integration"])).toBe(true);
    expect(shouldInitializeDatabase(["node", "vitest.mjs", "run"])).toBe(true);
  });
});

describe("commercial hardening · guest cart presale preview", () => {
  beforeEach(() => {
    findMany.mockReset();
  });

  it("requests only active products and preserves the presale flag for a sold-out preorder", async () => {
    findMany.mockResolvedValue([
      {
        id: "preorder-1",
        name: "Preorder product",
        slug: "preorder-product",
        images: [],
        price: "42.00",
        stock: 0,
        status: "ACTIVE",
        isPresale: true,
      },
    ]);

    const response = await previewGuestCart(
      new NextRequest("http://test.local/api/cart/preview?ids=preorder-1"),
      { params: {} },
    );
    const payload = (await response.json()) as {
      data: { products: Array<{ id: string; stock: number; isPresale: boolean }> };
    };

    expect(response.status).toBe(200);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ["preorder-1"] }, status: "ACTIVE" },
        select: expect.objectContaining({ isPresale: true }),
      }),
    );
    expect(payload.data.products).toEqual([
      expect.objectContaining({ id: "preorder-1", stock: 0, isPresale: true }),
    ]);
  });
});

describe("commercial hardening · checkout email proof gate", () => {
  it("requires emailVerified=true AND a non-null emailVerifiedAt (conjunction)", async () => {
    const { emailProofSatisfied } = await import("@/lib/auth/email-verification");
    const now = new Date();
    expect(emailProofSatisfied({ emailVerified: true, emailVerifiedAt: now })).toBe(true);
    // 存量「true 但无时间戳」的行没有真实验证证据：严格门控必须拒绝（合取缺一不可）
    expect(emailProofSatisfied({ emailVerified: true, emailVerifiedAt: null })).toBe(false);
    expect(emailProofSatisfied({ emailVerified: false, emailVerifiedAt: now })).toBe(false);
    expect(emailProofSatisfied({ emailVerified: false, emailVerifiedAt: null })).toBe(false);
  });

  it("defaults REQUIRE_VERIFIED_EMAIL_FOR_CHECKOUT to false so instant registration keeps ordering", async () => {
    vi.resetModules();
    const { env } = await import("@/lib/env");
    expect(env.REQUIRE_VERIFIED_EMAIL_FOR_CHECKOUT).toBe(false);
    expect(env.REGISTER_REQUIRE_EMAIL_VERIFICATION).toBe(false);
  });
});
