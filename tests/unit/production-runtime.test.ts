import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const { findUnique } = vi.hoisted(() => ({ findUnique: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { paymentChannel: { findUnique } },
}));
vi.mock("@/lib/payment/channel-crypto", () => ({
  decryptChannelConfig: vi.fn(() => ({ secretKey: "sk_live_db", webhookSecret: "whsec_db" })),
  encryptChannelConfig: vi.fn(() => "encrypted"),
}));
vi.mock("@/lib/env", () => ({
  env: {
    PAYMENT_MODE: "auto",
    STRIPE_SECRET_KEY: "",
    STRIPE_WEBHOOK_SECRET: "",
    REQUIRE_STRONG_SECRETS: true,
  },
  effectivePaymentMode: "mock",
  mockPaymentAllowedInProd: false,
}));

describe("production mail configuration guard", () => {
  it("rejects console and incomplete real providers, accepts complete resend/smtp", async () => {
    const { productionMailConfigIssues } = await import("@/lib/mail-config-guard");
    expect(productionMailConfigIssues({ MAIL_PROVIDER: "console" })).not.toEqual([]);
    expect(productionMailConfigIssues({ MAIL_PROVIDER: "resend", RESEND_API_KEY: "" })).not.toEqual(
      [],
    );
    expect(
      productionMailConfigIssues({
        MAIL_PROVIDER: "smtp",
        SMTP_HOST: "",
        SMTP_USER: "u",
        SMTP_PASS: "p",
      }),
    ).not.toEqual([]);
    expect(
      productionMailConfigIssues({ MAIL_PROVIDER: "resend", RESEND_API_KEY: "re_test" }),
    ).toEqual([]);
    expect(
      productionMailConfigIssues({
        MAIL_PROVIDER: "smtp",
        SMTP_HOST: "smtp.example.com",
        SMTP_USER: "u",
        SMTP_PASS: "p",
      }),
    ).toEqual([]);
  });
});

describe("DB Stripe runtime readiness", () => {
  it("accepts an enabled configured ready DB Stripe channel without env keys", async () => {
    findUnique.mockResolvedValue({
      id: "stripe-1",
      code: "stripe",
      name: "Stripe",
      provider: "stripe",
      enabled: true,
      sortOrder: 1,
      configEncrypted: "encrypted",
    });
    const { getStripeRuntimeReadiness } = await import("@/lib/payment/channel.service");
    await expect(getStripeRuntimeReadiness()).resolves.toMatchObject({ ready: true, source: "db" });
  });

  it("fails closed when neither env nor DB has a real channel", async () => {
    findUnique.mockResolvedValue(null);
    const { getStripeRuntimeReadiness } = await import("@/lib/payment/channel.service");
    await expect(getStripeRuntimeReadiness()).resolves.toMatchObject({
      ready: false,
      source: "none",
    });
  });
});

describe("production Compose wiring", () => {
  it("passes metrics and registration flags into the app container", () => {
    const compose = readFileSync("docker-compose.yml", "utf8");
    expect(compose).toContain("METRICS_TOKEN: ${METRICS_TOKEN:-}");
    expect(compose).toContain(
      "REGISTER_REQUIRE_EMAIL_VERIFICATION: ${REGISTER_REQUIRE_EMAIL_VERIFICATION:-false}",
    );
    expect(compose).toContain(
      "REQUIRE_VERIFIED_EMAIL_FOR_CHECKOUT: ${REQUIRE_VERIFIED_EMAIL_FOR_CHECKOUT:-false}",
    );
  });
});
