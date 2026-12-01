import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { updateOrderStatus } from "@/server/services/order.service";

/* 商业审计 Warning：COD 顾客自助 confirm-delivery 会写 paidAt 并结算佣金，
   但现金是否真的收到没有任何独立凭证。语义修正：
   - 顾客端对 COD 禁止 confirm-delivery（现金收款必须商家确认）；
   - 管理员可对 COD 订单 SHIPPED→DELIVERED（确认现金回款）。 */
const RUN = process.env.DATABASE_URL?.includes("ecommerce_test") ? describe : describe.skip;

RUN("COD delivery requires merchant cash confirmation", () => {
  let userId = "";
  let orderId = "";
  let addressId = "";

  beforeAll(async () => {
    const user = await prisma.user.findFirstOrThrow({ where: { email: "user@example.com" } });
    userId = user.id;
    const addr = await prisma.address.findFirstOrThrow({ where: { userId } });
    addressId = addr.id;
    const product = await prisma.product.findFirstOrThrow({ where: { stock: { gt: 0 } } });
    const order = await prisma.order.create({
      data: {
        orderNumber: `COD-${Date.now()}`,
        userId,
        status: "SHIPPED",
        isCashOnDelivery: true,
        codFee: 7,
        addressSnapshot: { recipientName: "COD Test" },
        subtotal: 100, shippingFee: 0, tax: 0, discount: 0, total: 100,
        currency: "USD",
        items: { create: [{ productId: product.id, productName: product.name, sku: product.sku, price: 100, quantity: 1, subtotal: 100 }] },
      },
    });
    orderId = order.id;
  });

  afterAll(async () => {
    if (orderId) await prisma.order.delete({ where: { id: orderId } }).catch(() => null);
  });

  it("merchant can confirm COD cash collection (SHIPPED→DELIVERED)", async () => {
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
    const delivered = await updateOrderStatus(order, "DELIVERED", { id: userId, name: "Admin" });
    expect(delivered.status).toBe("DELIVERED");
    expect(delivered.paidAt).not.toBeNull();
  });
});
