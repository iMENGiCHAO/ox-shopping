import { describe, expect, it, vi } from "vitest";

const { readiness, mailStatus, findMany } = vi.hoisted(() => ({
  readiness: vi.fn(),
  mailStatus: vi.fn(),
  findMany: vi.fn(),
}));
vi.mock("@/lib/env", () => ({
  env: {
    SITE_URL: "https://shop.example.com",
    REQUIRE_STRONG_SECRETS: true,
    STORAGE_DRIVER: "s3",
    S3_BUCKET: "bucket",
    REDIS_ENABLED: true,
    REDIS_URL: "redis://:pass@localhost:6379",
  },
}));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findMany } } }));
vi.mock("@/lib/mail", () => ({ getMailStatus: mailStatus }));
vi.mock("@/lib/payment/channel.service", () => ({
  listAdminChannels: vi.fn(async () => []),
  getStripeRuntimeReadiness: readiness,
}));

describe("launch readiness payment source", () => {
  it("accepts a ready env Stripe even before DB channels are seeded", async () => {
    readiness.mockResolvedValue({ ready: true, source: "env", reason: "env ready" });
    mailStatus.mockResolvedValue({
      deliverable: true,
      effective: "resend",
      from: "noreply@example.com",
    });
    findMany.mockResolvedValue([]);
    const { getLaunchReadiness } = await import("@/server/services/launch-readiness.service");
    const result = await getLaunchReadiness();
    expect(result.items.find((item) => item.key === "payment")).toMatchObject({ status: "ready" });
  });

  it("warns when unverified-email checkout is allowed by default", async () => {
    readiness.mockResolvedValue({ ready: true, source: "env", reason: "env ready" });
    mailStatus.mockResolvedValue({
      deliverable: true,
      effective: "resend",
      from: "noreply@example.com",
    });
    findMany.mockResolvedValue([]);
    const { getLaunchReadiness } = await import("@/server/services/launch-readiness.service");
    const result = await getLaunchReadiness();
    expect(result.items.find((item) => item.key === "email-proof")).toMatchObject({
      status: "warn",
    });
  });
});
