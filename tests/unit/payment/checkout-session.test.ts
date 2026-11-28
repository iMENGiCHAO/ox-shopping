import { describe, expect, it, vi } from "vitest";

const { createSession } = vi.hoisted(() => ({ createSession: vi.fn() }));

vi.mock("stripe", () => ({
  default: class StripeMock {
    checkout = { sessions: { create: createSession } };
  },
}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/env", () => ({
  env: { STRIPE_SECRET_KEY: "sk_test_checkout", SITE_URL: "https://shop.test" },
  effectivePaymentMode: "stripe",
}));

import { createCheckoutSession } from "@/lib/payment/stripe";

describe("Stripe Checkout Session 创建幂等", () => {
  it("同一订单的并发创建使用稳定键，过期轮换使用新键", async () => {
    createSession.mockResolvedValue({ id: "cs_test", url: "https://checkout.test/cs_test" });
    const order = {
      orderNumber: "ORD202611280001",
      currency: "USD",
      total: 12.34,
      customerEmail: "buyer@example.com",
    };
    const items = [{ name: "Order ORD202611280001", quantity: 1, price: 12.34 }];

    await createCheckoutSession(order, items);
    await createCheckoutSession(order, items);
    const firstKey = createSession.mock.calls[0]?.[1]?.idempotencyKey;
    expect(firstKey).toBeTruthy();
    expect(createSession.mock.calls[1]?.[1]?.idempotencyKey).toBe(firstKey);

    await createCheckoutSession({ ...order, previousSessionId: "cs_expired" }, items);
    expect(createSession.mock.calls[2]?.[1]?.idempotencyKey).not.toBe(firstKey);
  });
});
