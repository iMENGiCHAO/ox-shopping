import { beforeEach, describe, expect, it, vi } from "vitest";

const { create, decrypt, encrypt, findUnique, update, updateMany } = vi.hoisted(() => ({
  create: vi.fn(),
  decrypt: vi.fn(),
  encrypt: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { paymentChannel: { create, findUnique, update, updateMany } },
}));
vi.mock("@/lib/payment/channel-crypto", () => ({
  decryptChannelConfig: decrypt,
  encryptChannelConfig: encrypt,
}));
vi.mock("@/lib/env", () => ({
  effectivePaymentMode: "mock",
  env: { PAYMENT_MODE: "auto" },
  mockPaymentAllowedInProd: false,
}));

import { setChannelEnabled, upsertChannel } from "@/lib/payment/channel.service";

const stripeInput = (enabled: boolean, config: Record<string, unknown>) => ({
  code: "stripe",
  name: "Stripe",
  provider: "stripe",
  enabled,
  sortOrder: 1,
  config,
});

beforeEach(() => {
  for (const fn of [create, decrypt, encrypt, findUnique, update, updateMany]) fn.mockReset();
  encrypt.mockImplementation((value) => JSON.stringify(value));
  decrypt.mockImplementation((value) => JSON.parse(value));
  findUnique.mockResolvedValue(null);
  create.mockImplementation(async ({ data }) => ({ id: "created-id", ...data }));
  update.mockImplementation(async ({ data }) => ({ id: "existing-id", ...data }));
  updateMany.mockResolvedValue({ count: 1 });
});

describe("payment channel enablement guards", () => {
  it("rejects an enabled but unconfigured channel during upsert", async () => {
    await expect(
      upsertChannel({
        code: "alipay",
        name: "Alipay",
        provider: "alipay",
        enabled: true,
        sortOrder: 1,
        config: {},
      }),
    ).rejects.toThrow(/Configure this channel/i);
    expect(create).not.toHaveBeenCalled();
  });

  it("rejects Stripe without webhookSecret during upsert", async () => {
    await expect(
      upsertChannel(stripeInput(true, { secretKey: "sk_live_example" })),
    ).rejects.toThrow(/webhookSecret/i);
    expect(create).not.toHaveBeenCalled();
  });

  it("rejects Stripe without webhookSecret through setChannelEnabled", async () => {
    findUnique.mockResolvedValue({
      id: "stripe-1",
      code: "stripe",
      name: "Stripe",
      provider: "stripe",
      enabled: false,
      sortOrder: 1,
      configEncrypted: JSON.stringify({ secretKey: "sk_live_example" }),
    });

    await expect(setChannelEnabled("stripe-1", true)).rejects.toThrow(/webhookSecret/i);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("rejects mock enablement through upsert when production mock is disabled", async () => {
    await expect(
      upsertChannel({
        code: "mock",
        name: "Mock",
        provider: "mock",
        enabled: true,
        sortOrder: 1,
        config: {},
      }),
    ).rejects.toThrow(/Mock payment cannot be enabled/i);
    expect(create).not.toHaveBeenCalled();
  });

  it("rejects a mock provider even when its custom code is not literally mock", async () => {
    await expect(
      upsertChannel({
        code: "custom-demo-provider",
        name: "Custom demo provider",
        provider: "mock",
        enabled: true,
        sortOrder: 1,
        config: {},
      }),
    ).rejects.toThrow(/Mock payment cannot be enabled/i);
    expect(create).not.toHaveBeenCalled();
  });

  it("allows a fully configured Stripe channel to be enabled", async () => {
    const result = await upsertChannel(
      stripeInput(true, { secretKey: "sk_live_example", webhookSecret: "whsec_example" }),
    );
    expect(result.enabled).toBe(true);
    expect(create).toHaveBeenCalledOnce();
  });

  it("still allows incomplete configuration to be saved disabled", async () => {
    const result = await upsertChannel(stripeInput(false, {}));
    expect(result.enabled).toBe(false);
    expect(create).toHaveBeenCalledOnce();
  });
});
