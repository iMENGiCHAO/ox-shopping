import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { prisma } from "@/lib/prisma";
import { callApi, login } from "../helpers/api";
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/lib/constants";

function cookiesOf(jar: { get: (name: string) => string | undefined }) {
  const out: Record<string, string> = {};
  for (const name of [ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE]) {
    const value = jar.get(name);
    if (value) out[name] = value;
  }
  return out;
}

let orderId: string;
let refundId: string;
let orderNumber: string;
let adminJar: { get: (name: string) => string | undefined };
let customerJar: { get: (name: string) => string | undefined };

async function createCodRefund() {
  const user = await prisma.user.findUniqueOrThrow({ where: { email: "user@example.com" } });
  const product = await prisma.product.findFirstOrThrow({ where: { status: "ACTIVE" } });
  orderNumber = "COD-OFFLINE-" + Date.now() + "-" + Math.floor(Math.random() * 10000);
  const order = await prisma.order.create({
    data: {
      orderNumber,
      userId: user.id,
      contactEmail: user.email,
      status: "DELIVERED",
      subtotal: 10,
      shippingFee: 0,
      tax: 0,
      discount: 0,
      total: 10,
      currency: "USD",
      exchangeRate: 1,
      addressSnapshot: { recipientName: "COD Test" },
      paymentProvider: "cod",
      isCashOnDelivery: true,
      codFee: 0,
      paidAt: new Date(),
      items: {
        create: [
          {
            productId: product.id,
            productName: product.name,
            sku: product.sku,
            price: 10,
            quantity: 1,
            subtotal: 10,
          },
        ],
      },
    },
  });
  orderId = order.id;
  const refund = await prisma.refund.create({
    data: {
      orderId,
      userId: user.id,
      reason: "COD offline refund confirmation test",
      amount: 10,
      status: "APPROVED",
      idempotencyKey: "cod-offline-" + orderNumber,
    },
  });
  refundId = refund.id;
  await prisma.refundOutbox.create({
    data: { refundId, status: "PENDING", uniqueKey: refund.idempotencyKey },
  });
}

describe("COD offline refund confirmation", () => {
  beforeEach(async () => {
    adminJar = (await login("admin@example.com", "Admin@123456")).jar;
    customerJar = (await login("user@example.com", "User@123456")).jar;
    await createCodRefund();
  });

  it("does not mark an unconfirmed COD refund as completed", async () => {
    const { processRefundOutboxItem } = await import("@/server/services/order.service");
    const result = await processRefundOutboxItem(refundId);
    expect(result.state).toBe("PENDING");
    expect(await prisma.refund.findUniqueOrThrow({ where: { id: refundId } })).toMatchObject({
      status: "APPROVED",
      offlineConfirmedAt: null,
    });
    expect(await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).toMatchObject({
      status: "DELIVERED",
    });
    await prisma.order.deleteMany({ where: { id: orderId } });
  });

  it("completes only after admin offline confirmation and rejects replay", async () => {
    const { POST } = await import("@/app/api/admin/refunds/[id]/confirm-offline/route");
    const first = await callApi(POST, {
      method: "POST",
      cookies: cookiesOf(adminJar),
      params: { id: refundId },
      body: { note: "Cash returned to customer on delivery refund" },
    });
    expect(first.status).toBe(200);
    const updated = await prisma.refund.findUniqueOrThrow({ where: { id: refundId } });
    expect(updated).toMatchObject({
      status: "REFUNDED",
      offlineConfirmationNote: "Cash returned to customer on delivery refund",
    });
    expect(updated.offlineConfirmedAt).not.toBeNull();
    expect(updated.offlineConfirmedById).not.toBeNull();
    expect(await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).toMatchObject({
      status: "REFUNDED",
    });

    const second = await callApi(POST, {
      method: "POST",
      cookies: cookiesOf(adminJar),
      params: { id: refundId },
      body: { note: "Duplicate confirmation" },
    });
    expect(second.status).toBe(400);
    await prisma.order.deleteMany({ where: { id: orderId } });
  });

  it("shows offline confirmation only for delivered COD orders", () => {
    const source = readFileSync("src/app/admin/refunds/page.tsx", "utf8");
    expect(source).toContain('refund.order?.status === "DELIVERED"');
  });

  it("rejects customer confirmation with 403", async () => {
    const { POST } = await import("@/app/api/admin/refunds/[id]/confirm-offline/route");
    const response = await callApi(POST, {
      method: "POST",
      cookies: cookiesOf(customerJar),
      params: { id: refundId },
      body: { note: "Customer cannot confirm" },
    });
    expect(response.status).toBe(403);
    await prisma.order.deleteMany({ where: { id: orderId } });
  });
});
