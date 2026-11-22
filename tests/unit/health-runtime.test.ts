import { describe, expect, it, vi } from "vitest";

const { paymentReadiness, mailConfig, queryRaw } = vi.hoisted(() => ({
  paymentReadiness: vi.fn(),
  mailConfig: vi.fn(),
  queryRaw: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: queryRaw } }));
vi.mock("@/lib/env", () => ({ env: { REQUIRE_STRONG_SECRETS: true } }));
vi.mock("@/lib/payment/channel.service", () => ({ getStripeRuntimeReadiness: paymentReadiness }));
vi.mock("@/server/services/mail-config.service", () => ({ getMailRuntimeConfig: mailConfig }));

describe("production readiness dependencies", () => {
  it("returns 503 when no real payment channel exists", async () => {
    queryRaw.mockResolvedValue([{ "?column?": 1 }]);
    paymentReadiness.mockResolvedValue({ ready: false, source: "none", reason: "missing" });
    mailConfig.mockResolvedValue({ provider: "resend", resend: { apiKey: "re_test" } });
    const { GET } = await import("@/app/healthz/route");
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ payment: "unavailable" });
  });

  it("returns 503 when production mail falls back to console", async () => {
    queryRaw.mockResolvedValue([{ "?column?": 1 }]);
    paymentReadiness.mockResolvedValue({ ready: true, source: "db" });
    mailConfig.mockResolvedValue({ provider: "console", resend: { apiKey: "" } });
    const { GET } = await import("@/app/healthz/route");
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ mail: "unavailable" });
  });

  it("returns 200 only when DB, real payment and real mail are ready", async () => {
    queryRaw.mockResolvedValue([{ "?column?": 1 }]);
    paymentReadiness.mockResolvedValue({ ready: true, source: "db" });
    mailConfig.mockResolvedValue({ provider: "resend", resend: { apiKey: "re_test" } });
    const { GET } = await import("@/app/healthz/route");
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ database: "ok", payment: "ok", mail: "ok" });
  });
});
