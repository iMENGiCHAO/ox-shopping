import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { PaymentChannel } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/lib/constants";
import { encryptChannelConfig } from "@/lib/payment/channel-crypto";
import { resetRateLimit } from "@/lib/rate-limit";
import { callApi, getData, login } from "../helpers/api";

const { createCheckoutSession } = vi.hoisted(() => ({ createCheckoutSession: vi.fn() }));
vi.mock("@/lib/payment/stripe", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/payment/stripe")>();
  return { ...actual, createCheckoutSession };
});
vi.mock("@/lib/mail", () => ({ sendMail: vi.fn(async () => ({ delivered: true })) }));

const SUITE = `payment-readiness-${Date.now()}`;
let originalChannels: PaymentChannel[] = [];
let productId = "";
let categoryId = "";
let userId = "";
let addressId = "";
let userJar: { get(name: string): string | undefined };

function cookiesOf(jar: { get(name: string): string | undefined }) {
  const out: Record<string, string> = {};
  for (const name of [ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE]) {
    const value = jar.get(name);
    if (value) out[name] = value;
  }
  return out;
}

async function restoreChannels() {
  await prisma.paymentChannel.deleteMany();
  await prisma.paymentChannel.createMany({ data: originalChannels });
}

async function configureChannels(readyCode: "mock" | "stripe" | null) {
  await prisma.paymentChannel.updateMany({ data: { enabled: false } });
  await prisma.paymentChannel.update({
    where: { code: "paypal" },
    data: {
      enabled: true,
      configEncrypted: encryptChannelConfig({
        clientId: "configured-client",
        clientSecret: "configured-secret",
      }),
    },
  });
  if (readyCode === "mock") {
    await prisma.paymentChannel.update({ where: { code: "mock" }, data: { enabled: true } });
  }
  if (readyCode === "stripe") {
    await prisma.paymentChannel.update({
      where: { code: "stripe" },
      data: {
        enabled: true,
        configEncrypted: encryptChannelConfig({
          secretKey: "sk_test_payment_gate",
          webhookSecret: "whsec_payment_gate",
        }),
      },
    });
  }
}

async function submitOrder(channelCode?: string, shippingMethod = "standard", couponCode?: string) {
  await resetRateLimit(`order-create:${userId}`);
  const { POST } = await import("@/app/api/orders/route");
  return callApi(POST, {
    method: "POST",
    cookies: cookiesOf(userJar),
    body: {
      items: [{ productId, quantity: 1 }],
      addressId,
      shippingMethod,
      channelCode,
      couponCode,
      idempotencyKey: randomUUID(),
    },
  });
}

async function expectNoCommerceMutation() {
  expect(await prisma.order.count({ where: { items: { some: { productId } } } })).toBe(0);
  const product = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
  expect(product.stock).toBe(12);
  expect(product.soldCount).toBe(0);
  expect(await prisma.cartItem.count({ where: { userId, productId, quantity: 2 } })).toBe(1);
}

beforeAll(async () => {
  originalChannels = await prisma.paymentChannel.findMany();
  const category = await prisma.category.create({
    data: { name: "Payment readiness gate", slug: `${SUITE}-category` },
  });
  categoryId = category.id;
  const product = await prisma.product.create({
    data: {
      name: "Payment readiness product",
      slug: `${SUITE}-product`,
      sku: `${SUITE}-sku`,
      description: "Payment readiness integration fixture",
      price: 25,
      stock: 12,
      status: "ACTIVE",
      categoryId,
      images: [],
    },
  });
  productId = product.id;
  const buyer = await prisma.user.findUniqueOrThrow({ where: { email: "user@example.com" } });
  userId = buyer.id;
  addressId = (await prisma.address.findFirstOrThrow({ where: { userId } })).id;
  userJar = (await login("user@example.com", "User@123456")).jar;
});

beforeEach(async () => {
  createCheckoutSession.mockReset();
  await prisma.order.deleteMany({ where: { items: { some: { productId } } } });
  await prisma.cartItem.deleteMany({ where: { userId, productId } });
  await prisma.cartItem.create({ data: { userId, productId, quantity: 2, attributesKey: "" } });
  await prisma.product.update({ where: { id: productId }, data: { stock: 12, soldCount: 0 } });
  await restoreChannels();
  await prisma.coupon.deleteMany({ where: { code: { startsWith: SUITE } } });
});

afterAll(async () => {
  await restoreChannels();
  await prisma.order.deleteMany({ where: { items: { some: { productId } } } });
  await prisma.product.deleteMany({ where: { id: productId } });
  await prisma.shippingMethod.deleteMany({ where: { code: { startsWith: SUITE } } });
  await prisma.category.deleteMany({ where: { id: categoryId } });
});

describe("order payment readiness gate", () => {
  it("settles a fully discounted order without any ready gateway", async () => {
    await configureChannels(null);
    const code = `${SUITE}-free`.toUpperCase();
    const freeShippingCode = `${SUITE}-free-shipping`;
    await prisma.shippingMethod.create({
      data: { code: freeShippingCode, name: "Free test shipping", fee: 0, isCashOnDelivery: false },
    });
    await prisma.coupon.create({
      data: {
        code,
        type: "FIXED",
        value: 1000,
        minSpend: 0,
        perUserLimit: 1,
        startsAt: new Date(Date.now() - 1000),
        endsAt: new Date(Date.now() + 86_400_000),
      },
    });
    const response = await submitOrder(undefined, freeShippingCode, code);
    const diagnostic = await response.clone().text();
    expect(response.status, diagnostic).toBe(200);
    const created = await getData<{
      order: { orderNumber: string };
      paymentInitializationFailed: boolean;
    }>(response);
    expect(created.paymentInitializationFailed).toBe(false);
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { orderNumber: created.order.orderNumber } }))
        .status,
    ).toBe("PAID");
    expect(createCheckoutSession).not.toHaveBeenCalled();
  });

  it("rejects a zero-total bypass if the locked order total becomes positive", async () => {
    await configureChannels(null);
    const { createOrder } = await import("@/server/services/order.service");
    await expect(
      createOrder({
        userId,
        items: [{ productId, quantity: 1 }],
        addressId,
        shippingMethod: "standard",
        allowZeroTotalWithoutChannel: true,
      }),
    ).rejects.toThrow("Order total changed");
    await expectNoCommerceMutation();
  });

  it("rejects zero ready channels before order, stock, or cart writes", async () => {
    await configureChannels(null);
    const response = await submitOrder();
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error?: { message?: string } };
    expect(body.error?.message).toContain("No payment methods are currently available");
    await expectNoCommerceMutation();
  });

  it("rejects a selected configured-but-not-ready channel before any commerce writes", async () => {
    await configureChannels("mock");
    const response = await submitOrder("paypal");
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error?: { message?: string } };
    expect(body.error?.message).toContain("Selected payment method is not available");
    await expectNoCommerceMutation();
  });

  it("allows COD review submission with zero online channels", async () => {
    await configureChannels(null);
    const response = await submitOrder(undefined, "cod");
    expect(response.status).toBe(200);
    const created = await getData<{
      order: { status: string; isCashOnDelivery: boolean };
      paymentInitializationFailed: boolean;
    }>(response);
    expect(created.order.status).toBe("PROCESSING");
    expect(created.order.isCashOnDelivery).toBe(true);
    expect(created.paymentInitializationFailed).toBe(false);
  });

  it("keeps a legitimate pending order and Pay now retry for a transient gateway failure", async () => {
    await configureChannels("stripe");
    createCheckoutSession.mockRejectedValueOnce(new Error("temporary gateway outage"));
    const response = await submitOrder("stripe");
    expect(response.status).toBe(200);
    const created = await getData<{
      order: { orderNumber: string; status: string };
      paymentUrl: string | null;
      paymentInitializationFailed: boolean;
    }>(response);
    expect(created.order.status).toBe("PENDING_PAYMENT");
    expect(created.paymentUrl).toBeNull();
    expect(created.paymentInitializationFailed).toBe(true);

    createCheckoutSession.mockResolvedValueOnce({
      url: "https://checkout.stripe.test/cs_retry",
      sessionId: "cs_retry",
    });
    await resetRateLimit(`order-pay:${created.order.orderNumber}`);
    const { POST: pay } = await import("@/app/api/orders/[orderNumber]/pay/route");
    const retry = await callApi(pay, {
      method: "POST",
      cookies: cookiesOf(userJar),
      params: { orderNumber: created.order.orderNumber },
    });
    expect(retry.status).toBe(200);
    const retried = await getData<{ paymentUrl: string }>(retry);
    expect(retried.paymentUrl).toBe("https://checkout.stripe.test/cs_retry");
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { orderNumber: created.order.orderNumber } }))
        .status,
    ).toBe("PENDING_PAYMENT");
  });
});
