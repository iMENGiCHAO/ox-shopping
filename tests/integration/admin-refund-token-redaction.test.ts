import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/lib/constants";
import { callApi, login } from "../helpers/api";

const SUITE = `admin-refund-token-${Date.now()}`;
const GUEST_TOKEN = `${SUITE}-guest-secret-token`;
let orderId = "";

function cookiesOf(jar: { get: (name: string) => string | undefined }) {
  const out: Record<string, string> = {};
  for (const name of [ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE]) {
    const value = jar.get(name);
    if (value) out[name] = value;
  }
  return out;
}

beforeAll(async () => {
  const product = await prisma.product.findFirstOrThrow({ where: { status: "ACTIVE" } });
  const order = await prisma.order.create({
    data: {
      orderNumber: SUITE,
      status: "PAID",
      contactEmail: "guest@example.com",
      accessToken: GUEST_TOKEN,
      subtotal: 10,
      shippingFee: 0,
      tax: 0,
      discount: 0,
      total: 10,
      currency: "USD",
      addressSnapshot: { recipientName: "Guest Refund" },
      items: {
        create: {
          productId: product.id,
          productName: product.name,
          sku: product.sku,
          price: 10,
          quantity: 1,
          subtotal: 10,
        },
      },
    },
  });
  orderId = order.id;
  await prisma.refund.create({
    data: {
      orderId,
      amount: 10,
      reason: "Token redaction regression",
      idempotencyKey: `${SUITE}-refund`,
    },
  });
});

afterAll(async () => {
  await prisma.refund.deleteMany({ where: { orderId } });
  await prisma.order.deleteMany({ where: { id: orderId } });
});

describe("admin refund response safety", () => {
  it("never exposes a guest order access token to staff list responses", async () => {
    const { jar } = await login("support@example.com", "Support@123456");
    const { GET } = await import("@/app/api/admin/refunds/route");
    const response = await callApi(GET, { cookies: cookiesOf(jar) });
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain(SUITE);
    expect(text).not.toContain(GUEST_TOKEN);
    expect(text).not.toContain("accessToken");
  });
});
