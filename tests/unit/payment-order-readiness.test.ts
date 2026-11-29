import { beforeEach, describe, expect, it, vi } from "vitest";

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { paymentChannel: { findMany } } }));
vi.mock("@/lib/payment/channel-crypto", () => ({
  decryptChannelConfig: (value: string) => JSON.parse(value) as Record<string, unknown>,
  encryptChannelConfig: (value: Record<string, unknown>) => JSON.stringify(value),
}));

import * as channelService from "@/lib/payment/channel.service";

type Resolver = (channelCode: string | null, currency?: string) => Promise<string>;
const resolve = (channelService as unknown as { resolvePaymentChannelForOrder?: Resolver })
  .resolvePaymentChannelForOrder;

function row(code: string, provider: string, config: Record<string, unknown>, enabled = true) {
  return {
    id: `channel-${code}`,
    code,
    name: code,
    provider,
    enabled,
    sortOrder: 0,
    configEncrypted: JSON.stringify(config),
  };
}

const unavailableRows = () => [
  row("alipay", "alipay", { appId: "app", privateKey: "private", alipayPublicKey: "public" }),
  row("wechat", "wechat", {
    mchId: "1234567890",
    apiV3Key: "secret",
    serialNo: "serial",
    merchantPrivateKey: "private",
  }),
  row("bankcard", "bankcard", {
    gatewayUrl: "https://gw.test",
    merchantId: "merchant",
    secretKey: "secret",
  }),
  row("paypal", "paypal", { clientId: "client", clientSecret: "secret" }),
];

describe("order payment readiness resolver", () => {
  beforeEach(() => findMany.mockReset());

  it("rejects zero ready channels even when every enabled provider is configured", async () => {
    findMany.mockResolvedValue(unavailableRows());
    expect(resolve).toBeTypeOf("function");
    await expect(resolve!(null, "CNY")).rejects.toThrow(
      "No payment methods are currently available",
    );
  });

  it("rejects an explicitly selected not-ready channel when another channel is ready", async () => {
    findMany.mockResolvedValue([row("mock", "mock", {}), ...unavailableRows()]);
    expect(resolve).toBeTypeOf("function");
    await expect(resolve!("paypal", "USD")).rejects.toThrow(
      "Selected payment method is not available",
    );
  });

  it("returns a ready selected channel without contacting a gateway", async () => {
    findMany.mockResolvedValue([row("mock", "mock", {})]);
    expect(resolve).toBeTypeOf("function");
    await expect(resolve!("mock", "USD")).resolves.toBe("mock");
  });
});
