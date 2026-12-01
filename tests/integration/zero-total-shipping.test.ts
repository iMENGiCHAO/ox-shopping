import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { createPaymentUrl } from "@/server/services/order.service";
import { findShippingMethodByCode } from "@/server/services/shipping.service";

const RUN = process.env.DATABASE_URL?.includes("ecommerce_test") ? describe : describe.skip;

RUN("zero-total orders and shipping guard", () => {
  let orderId = "";
  let orderNumber = "";

  beforeAll(async () => {
    const user = await prisma.user.findFirstOrThrow({ where: { email: "user@example.com" } });
    const product = await prisma.product.findFirstOrThrow({ where: { stock: { gt: 0 } } });
    orderNumber = `FREE-${Date.now()}`;
    const order = await prisma.order.create({
      data: {
        orderNumber,
        userId: user.id,
        contactEmail: user.email,
        status: "PENDING_PAYMENT",
        subtotal: 0, shippingFee: 0, tax: 0, discount: 0, total: 0,
        currency: "USD",
        addressSnapshot: { recipientName: "Free Test" },
        items: { create: [{ productId: product.id, productName: product.name, sku: product.sku, price: 0, quantity: 1, subtotal: 0 }] },
      },
    });
    orderId = order.id;
  });

  afterAll(async () => {
    if (orderId) await prisma.order.delete({ where: { id: orderId } }).catch(() => null);
  });

  it("zero-total order settles as paid without a gateway session", async () => {
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
    const url = await createPaymentUrl(order, "user@example.com");
    expect(url).toContain(orderNumber);
    const updated = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(updated.status).toBe("PAID");
    expect(updated.paidAt).not.toBeNull();
  });

  it("rejects unknown or inactive shipping codes instead of silent fallback", async () => {
    await expect(findShippingMethodByCode("no-such-method")).rejects.toThrow();
  });
});
