import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { createOrder } from "@/server/services/order.service";
import { specKey } from "@/server/services/cart.service";
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/lib/constants";
import { resetRateLimit } from "@/lib/rate-limit";
import { callApi, login } from "../helpers/api";

const SUITE = `order-create-regressions-${Date.now()}`;
const BLACK = [{ name: "Color", value: "Black" }];
const WHITE = [{ name: "Color", value: "White" }];

function cookiesOf(jar: { get: (name: string) => string | undefined }) {
  const out: Record<string, string> = {};
  for (const name of [ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE]) {
    const value = jar.get(name);
    if (value) out[name] = value;
  }
  return out;
}

describe("createOrder snapshot and cart quantity regressions", () => {
  let userId = "";
  let categoryId = "";

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: {
        email: `${SUITE}@test.local`,
        passwordHash: "integration-test-only",
        name: "Order create regression",
      },
    });
    userId = user.id;
    const category = await prisma.category.create({
      data: { name: "Order create regressions", slug: `${SUITE}-category` },
    });
    categoryId = category.id;
  });

  beforeEach(() => {
    globalThis.__TEST_COOKIES__ = { get: () => undefined };
  });

  afterAll(async () => {
    await prisma.order.deleteMany({ where: { userId } });
    await prisma.cartItem.deleteMany({ where: { userId } });
    expect(await prisma.order.count({ where: { userId } })).toBe(0);
    expect(await prisma.cartItem.count({ where: { userId } })).toBe(0);

    await prisma.user.deleteMany({ where: { email: `${SUITE}@test.local` } });
    await prisma.product.deleteMany({ where: { slug: { startsWith: SUITE } } });
    await prisma.category.deleteMany({ where: { slug: `${SUITE}-category` } });

    const [users, products, categories] = await Promise.all([
      prisma.user.count({ where: { email: `${SUITE}@test.local` } }),
      prisma.product.count({ where: { slug: { startsWith: SUITE } } }),
      prisma.category.count({ where: { slug: `${SUITE}-category` } }),
    ]);
    expect({ users, products, categories }).toEqual({ users: 0, products: 0, categories: 0 });
  });

  async function createVariantProduct(suffix: string) {
    return prisma.product.create({
      data: {
        name: `Variant snapshot ${suffix}`,
        slug: `${SUITE}-${suffix}`,
        sku: `${SUITE}-${suffix}-parent`,
        description: "Order create integration regression fixture",
        price: 100,
        stock: 20,
        status: "ACTIVE",
        categoryId,
        images: [`/${SUITE}-${suffix}-parent.png`],
        attributes: [{ name: "Color", values: ["Black", "White"] }],
        variants: {
          create: [
            {
              attributes: BLACK,
              signature: "Color:Black",
              stock: 10,
              price: 120,
              sku: `${SUITE}-${suffix}-black`,
              image: `/${SUITE}-${suffix}-black.png`,
            },
            {
              attributes: WHITE,
              signature: "Color:White",
              stock: 10,
              price: 110,
              sku: `${SUITE}-${suffix}-white`,
              image: `/${SUITE}-${suffix}-white.png`,
            },
          ],
        },
      },
    });
  }

  function orderInput(productId: string, quantity: number) {
    return {
      userId,
      items: [{ productId, quantity, attributes: BLACK }],
      shippingAddress: {
        country: "US",
        firstName: "Order",
        lastName: "Regression",
        line1: "1 Test Street",
        city: "Test City",
        state: "CA",
        postalCode: "90001",
      },
      shippingMethod: "standard",
      channelCode: "mock",
    };
  }

  it("snapshots the selected variant SKU and image into the order item and CSV", async () => {
    const product = await createVariantProduct("snapshot");
    const order = await createOrder(orderInput(product.id, 1));

    expect(order.items).toHaveLength(1);
    expect(order.items[0]).toEqual(
      expect.objectContaining({
        sku: `${SUITE}-snapshot-black`,
        productImage: `/${SUITE}-snapshot-black.png`,
      }),
    );

    const admin = await prisma.user.findUniqueOrThrow({ where: { email: "admin@example.com" } });
    await resetRateLimit(`admin-export:${admin.id}`);
    const { jar } = await login("admin@example.com", "Admin@123456");
    const { GET } = await import("@/app/api/admin/orders/export/route");
    const response = await callApi(GET, {
      cookies: cookiesOf(jar),
      headers: { "x-test-url": `/?q=${encodeURIComponent(order.orderNumber)}` },
    });
    expect(response.status).toBe(200);
    const csv = await response.text();
    expect(csv).toContain(`${SUITE}-snapshot-black`);
    expect(csv).not.toContain(`${SUITE}-snapshot-parent`);
  });

  it("decrements a partially purchased cart line and preserves other variants", async () => {
    const product = await createVariantProduct("cart");
    await prisma.cartItem.createMany({
      data: [
        {
          userId,
          productId: product.id,
          quantity: 5,
          attributes: BLACK,
          attributesKey: specKey(BLACK),
        },
        {
          userId,
          productId: product.id,
          quantity: 4,
          attributes: WHITE,
          attributesKey: specKey(WHITE),
        },
      ],
    });

    await createOrder(orderInput(product.id, 2));

    const blackLine = await prisma.cartItem.findUnique({
      where: {
        userId_productId_attributesKey: {
          userId,
          productId: product.id,
          attributesKey: specKey(BLACK),
        },
      },
    });
    const whiteLine = await prisma.cartItem.findUnique({
      where: {
        userId_productId_attributesKey: {
          userId,
          productId: product.id,
          attributesKey: specKey(WHITE),
        },
      },
    });
    expect(blackLine?.quantity).toBe(3);
    expect(whiteLine?.quantity).toBe(4);

    await createOrder(orderInput(product.id, 3));
    expect(
      await prisma.cartItem.count({
        where: { userId, productId: product.id, attributesKey: specKey(BLACK) },
      }),
    ).toBe(0);
  });
});
