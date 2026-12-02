import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { callApi, login } from "../helpers/api";
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/lib/constants";
import { resetRateLimit } from "@/lib/rate-limit";

function cookiesOf(jar: { get: (name: string) => string | undefined }) {
  const out: Record<string, string> = {};
  for (const name of [ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE]) {
    const value = jar.get(name);
    if (value) out[name] = value;
  }
  return out;
}

const GUEST_EXPORT_SUITE = `EXPORT-GUEST-CONTACT-${Date.now()}`;

describe("admin order export filters", () => {
  it("exports only presale orders when presale=true", async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "user@example.com" } });
    const products = await prisma.product.findMany({ where: { status: "ACTIVE" }, take: 2 });
    const preProduct = products[0]!;
    const normalProduct = products[1]!;
    await prisma.product.update({ where: { id: preProduct.id }, data: { isPresale: true } });
    await prisma.product.update({ where: { id: normalProduct.id }, data: { isPresale: false } });
    const makeOrder = (orderNumber: string, productId: string, productName: string, sku: string) =>
      prisma.order.create({
        data: {
          orderNumber,
          userId: user.id,
          contactEmail: user.email,
          status: "PAID",
          subtotal: 10,
          shippingFee: 0,
          tax: 0,
          discount: 0,
          total: 10,
          currency: "USD",
          exchangeRate: 1,
          addressSnapshot: { recipientName: "Export Test" },
          items: {
            create: [{ productId, productName, sku, price: 10, quantity: 1, subtotal: 10 }],
          },
        },
      });
    const pre = await makeOrder("EXPORT-PRE-ORDER", preProduct.id, preProduct.name, preProduct.sku);
    const normal = await makeOrder(
      "EXPORT-NORMAL-ORDER",
      normalProduct.id,
      normalProduct.name,
      normalProduct.sku,
    );

    const admin = await prisma.user.findUniqueOrThrow({ where: { email: "admin@example.com" } });
    await resetRateLimit(`admin-export:${admin.id}`);
    const { jar } = await login("admin@example.com", "Admin@123456");
    const { GET } = await import("@/app/api/admin/orders/export/route");
    const response = await callApi(GET, {
      cookies: cookiesOf(jar),
      headers: { "x-test-url": "/?presale=true" },
    });
    expect(response.status).toBe(200);
    const csv = await response.text();
    expect(csv).toContain(pre.orderNumber);
    expect(csv).not.toContain(normal.orderNumber);

    await prisma.order.deleteMany({ where: { id: { in: [pre.id, normal.id] } } });
    await prisma.product.update({ where: { id: preProduct.id }, data: { isPresale: false } });
  });

  it("writes the order total only once for a multi-item order", async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "user@example.com" } });
    const product = await prisma.product.findFirstOrThrow({ where: { status: "ACTIVE" } });
    const order = await prisma.order.create({
      data: {
        orderNumber: "EXPORT-MULTI-ITEM",
        userId: user.id,
        contactEmail: user.email,
        status: "PAID",
        subtotal: 10,
        shippingFee: 1,
        tax: 0.5,
        discount: 1.5,
        total: 10,
        couponCode: "SAVE",
        isCashOnDelivery: true,
        codFee: 2,
        currency: "USD",
        exchangeRate: 1,
        addressSnapshot: { recipientName: "Export Test" },
        items: {
          create: [
            {
              productId: product.id,
              productName: product.name,
              sku: product.sku,
              price: 6,
              quantity: 1,
              subtotal: 6,
            },
            {
              productId: product.id,
              productName: product.name,
              sku: product.sku,
              price: 4,
              quantity: 1,
              subtotal: 4,
            },
          ],
        },
      },
    });
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: "admin@example.com" } });
    await resetRateLimit(`admin-export:${admin.id}`);
    const { jar } = await login("admin@example.com", "Admin@123456");
    const { GET } = await import("@/app/api/admin/orders/export/route");
    const response = await callApi(GET, { cookies: cookiesOf(jar) });
    const csv = await response.text();
    const lines = csv
      .trim()
      .split("\n")
      .filter((line) => line.includes(order.orderNumber));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain(",USD,10,1,10,0.5,1.5,SAVE,2,");
    expect(lines[1]).not.toContain("10.00");
    expect(lines[1]).toContain(",,,,,,,,");
    expect(csv.split("\n")[0]).toContain("小计,税额,折扣,优惠券,COD费用");
    await prisma.order.delete({ where: { id: order.id } });
  });

  it("uses the guest contact email instead of exporting an empty customer email", async () => {
    const product = await prisma.product.findFirstOrThrow({ where: { status: "ACTIVE" } });
    const order = await prisma.order.create({
      data: {
        orderNumber: GUEST_EXPORT_SUITE,
        contactEmail: "guest-export@example.com",
        accessToken: `${GUEST_EXPORT_SUITE}-secret-token`,
        status: "PAID",
        subtotal: 10,
        shippingFee: 0,
        tax: 0,
        discount: 0,
        total: 10,
        currency: "USD",
        exchangeRate: 1,
        addressSnapshot: { recipientName: "Guest Export" },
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
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: "admin@example.com" } });
    await resetRateLimit(`admin-export:${admin.id}`);
    const { jar } = await login("admin@example.com", "Admin@123456");
    const { GET } = await import("@/app/api/admin/orders/export/route");
    const response = await callApi(GET, { cookies: cookiesOf(jar) });
    expect(response.status).toBe(200);
    const csv = await response.text();
    expect(csv).toContain("guest-export@example.com");
    expect(csv).not.toContain(`${GUEST_EXPORT_SUITE}-secret-token`);
    await prisma.order.delete({ where: { id: order.id } });
  });
});
