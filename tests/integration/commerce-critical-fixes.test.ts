import { beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/lib/constants";
import { callApi, getData, login } from "../helpers/api";

const { createCheckoutSession, createStripeRefund, retrieveCheckoutSession } = vi.hoisted(() => ({
  createCheckoutSession: vi.fn(),
  createStripeRefund: vi.fn(),
  retrieveCheckoutSession: vi.fn(),
}));
vi.mock("@/lib/payment/stripe", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/payment/stripe")>();
  return { ...actual, createCheckoutSession, createStripeRefund, retrieveCheckoutSession };
});
vi.mock("@/lib/mail", () => ({ sendMail: vi.fn(async () => ({ delivered: true })) }));

type ItemInput = {
  productId: string;
  quantity: number;
  attributes?: { name: string; value: string }[];
};
type Jar = { get: (name: string) => string | undefined };

const SUITE = `commerce-critical-${Date.now()}`;
let productId = "";
let userId = "";
let addressId = "";
let categoryId = "";
let userJar: Jar;
let adminJar: Jar;

function cookiesOf(jar: Jar): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of [ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE]) {
    const value = jar.get(name);
    if (value) out[name] = value;
  }
  return out;
}

async function submitOrder(items: ItemInput[]): Promise<Response> {
  const { resetRateLimit } = await import("@/lib/rate-limit");
  await resetRateLimit(`order-create:${userId}`);
  const { POST } = await import("@/app/api/orders/route");
  return callApi(POST, {
    method: "POST",
    cookies: cookiesOf(userJar),
    body: { items, addressId, shippingMethod: "standard" },
  });
}

async function createPendingOrder(
  items?: ItemInput[],
): Promise<{ orderNumber: string; total: number }> {
  const res = await submitOrder(items ?? [{ productId, quantity: 1 }]);
  expect(res.status).toBe(200);
  const data = await getData<{ order: { orderNumber: string; total: number } }>(res);
  return data.order;
}

async function baseProductSnapshot(): Promise<{ stock: number; soldCount: number }> {
  return prisma.product.findUniqueOrThrow({
    where: { id: productId },
    select: { stock: true, soldCount: true },
  });
}

async function restoreBaseProduct(snapshot: { stock: number; soldCount: number }): Promise<void> {
  await prisma.product.update({ where: { id: productId }, data: snapshot });
}

beforeAll(async () => {
  const product = await prisma.product.findFirstOrThrow({
    where: { status: "ACTIVE", stock: { gt: 20 } },
  });
  productId = product.id;
  categoryId = product.categoryId;
  const buyer = await prisma.user.findUniqueOrThrow({ where: { email: "user@example.com" } });
  userId = buyer.id;
  userJar = (await login("user@example.com", "User@123456")).jar;
  adminJar = (await login("admin@example.com", "Admin@123456")).jar;
  addressId = (await prisma.address.findFirstOrThrow({ where: { userId } })).id;
});

describe("支付 Critical 修复回归", () => {
  it("两个不同 PaymentIntent 交错时，CAS 失败者也原路退款", async () => {
    const baseline = await baseProductSnapshot();
    const { orderNumber, total } = await createPendingOrder();
    createStripeRefund.mockReset().mockResolvedValue({ id: "re_duplicate", status: "succeeded" });
    const original: typeof prisma.order.findUnique = prisma.order.findUnique.bind(prisma.order);
    const findSpy = vi.spyOn(prisma.order, "findUnique");
    try {
      await prisma.order.update({
        where: { orderNumber },
        data: { paymentProvider: "stripe", paymentSessionId: null, paymentId: null },
      });
      let snapshots = 0;
      let release!: () => void;
      const barrier = new Promise<void>((resolve) => {
        release = resolve;
      });
      findSpy.mockImplementation((async (args: Parameters<typeof prisma.order.findUnique>[0]) => {
        const isInitialSnapshot = args?.where?.orderNumber === orderNumber && snapshots < 2;
        if (isInitialSnapshot) {
          snapshots += 1;
          if (snapshots === 2) release();
          await barrier;
        }
        return original(args);
      }) as unknown as typeof prisma.order.findUnique);
      const { markOrderPaid } = await import("@/server/services/order.service");
      await Promise.all([
        markOrderPaid(orderNumber, "pi_interleave_a"),
        markOrderPaid(orderNumber, "pi_interleave_b"),
      ]);
      expect(snapshots).toBe(2);
      const paid = await prisma.order.findUniqueOrThrow({ where: { orderNumber } });
      const duplicate =
        paid.paymentId === "pi_interleave_a" ? "pi_interleave_b" : "pi_interleave_a";
      expect(createStripeRefund).toHaveBeenCalledTimes(1);
      expect(createStripeRefund).toHaveBeenCalledWith(
        duplicate,
        total,
        undefined,
        `double-paid-${orderNumber}-${duplicate}`,
      );
    } finally {
      findSpy.mockRestore();
      await prisma.order.deleteMany({ where: { orderNumber } });
      await restoreBaseProduct(baseline);
    }
  });

  it("渠道 Stripe retrieve/refund 使用同一 keys，读取失败也优先使用 webhook 已验证 PI", async () => {
    const baseline = await baseProductSnapshot();
    const first = await createPendingOrder();
    const second = await createPendingOrder();
    const previous = await prisma.paymentChannel.findUnique({ where: { code: "stripe" } });
    try {
      const { upsertChannel } = await import("@/lib/payment/channel.service");
      await upsertChannel({
        id: previous?.id,
        code: "stripe",
        name: "Stripe",
        provider: "stripe",
        enabled: true,
        sortOrder: 0,
        config: { secretKey: "sk_test_channel", webhookSecret: "whsec_test_channel" },
      });
      for (const [orderNumber, sessionId] of [
        [first.orderNumber, "cs_channel_retrieve"],
        [second.orderNumber, "cs_channel_failure"],
      ] as const) {
        await prisma.order.update({
          where: { orderNumber },
          data: {
            status: "CANCELLED",
            cancelledAt: new Date(),
            paymentProvider: "stripe",
            paymentSessionId: sessionId,
            paymentId: null,
          },
        });
      }
      createStripeRefund.mockReset().mockImplementation(async (paymentId: string) => ({
        id: `re_${paymentId}`,
        status: "succeeded",
      }));
      retrieveCheckoutSession
        .mockReset()
        .mockResolvedValueOnce({ payment_intent: "pi_retrieved_channel" });
      const { markOrderPaid } = await import("@/server/services/order.service");
      await markOrderPaid(first.orderNumber);
      expect(retrieveCheckoutSession).toHaveBeenCalledWith("cs_channel_retrieve", {
        secretKey: "sk_test_channel",
      });
      expect(createStripeRefund).toHaveBeenCalledWith(
        "pi_retrieved_channel",
        first.total,
        { secretKey: "sk_test_channel" },
        `late-paid-${first.orderNumber}`,
      );

      retrieveCheckoutSession.mockReset().mockResolvedValue(null);
      await markOrderPaid(second.orderNumber, "pi_verified_channel");
      expect(retrieveCheckoutSession).not.toHaveBeenCalled();
      expect(createStripeRefund).toHaveBeenCalledWith(
        "pi_verified_channel",
        second.total,
        { secretKey: "sk_test_channel" },
        `late-paid-${second.orderNumber}`,
      );
      const refund = await prisma.refund.findUniqueOrThrow({
        where: { idempotencyKey: `late-paid-${second.orderNumber}` },
      });
      expect(refund.status).toBe("REFUNDED");
    } finally {
      if (previous) {
        await prisma.paymentChannel.update({
          where: { id: previous.id },
          data: {
            code: previous.code,
            name: previous.name,
            provider: previous.provider,
            enabled: previous.enabled,
            sortOrder: previous.sortOrder,
            configEncrypted: previous.configEncrypted,
          },
        });
      } else {
        await prisma.paymentChannel.deleteMany({ where: { code: "stripe" } });
      }
      await prisma.order.deleteMany({
        where: { orderNumber: { in: [first.orderNumber, second.orderNumber] } },
      });
      await restoreBaseProduct(baseline);
    }
  });

  it("历史 enabled Stripe 渠道缺 webhookSecret 时拒绝创建支付", async () => {
    const baseline = await baseProductSnapshot();
    const { orderNumber } = await createPendingOrder();
    const previous = await prisma.paymentChannel.findUnique({ where: { code: "stripe" } });
    try {
      const { encryptChannelConfig } = await import("@/lib/payment/channel-crypto");
      await prisma.paymentChannel.upsert({
        where: { code: "stripe" },
        create: {
          code: "stripe",
          name: "Stripe",
          provider: "stripe",
          enabled: true,
          sortOrder: 0,
          configEncrypted: encryptChannelConfig({ secretKey: "sk_test_without_webhook" }),
        },
        update: {
          enabled: true,
          configEncrypted: encryptChannelConfig({ secretKey: "sk_test_without_webhook" }),
        },
      });
      const order = await prisma.order.update({
        where: { orderNumber },
        data: { paymentProvider: "stripe", paymentSessionId: null },
        include: { items: true },
      });
      createCheckoutSession.mockReset().mockResolvedValue({
        id: "cs_should_not_create",
        url: "https://checkout.test/should-not-create",
      });
      const { createPaymentUrl } = await import("@/server/services/order.service");
      await expect(createPaymentUrl(order, "user@example.com")).rejects.toThrow("not configured");
      expect(createCheckoutSession).not.toHaveBeenCalled();
    } finally {
      if (previous) {
        await prisma.paymentChannel.update({
          where: { id: previous.id },
          data: { enabled: previous.enabled, configEncrypted: previous.configEncrypted },
        });
      } else {
        await prisma.paymentChannel.deleteMany({ where: { code: "stripe" } });
      }
      await prisma.order.deleteMany({ where: { orderNumber } });
      await restoreBaseProduct(baseline);
    }
  });

  it("stale PAID 快照遇上锁内 SHIPPED 时不回补库存", async () => {
    const baseline = await baseProductSnapshot();
    const { orderNumber } = await createPendingOrder();
    try {
      const { POST: mockPay } = await import("@/app/api/orders/[orderNumber]/mock-pay/route");
      const paidResponse = await callApi(mockPay, {
        method: "POST",
        cookies: cookiesOf(userJar),
        params: { orderNumber },
      });
      expect(paidResponse.status).toBe(200);
      const stale = await prisma.order.findUniqueOrThrow({
        where: { orderNumber },
        include: { items: true },
      });
      expect(stale.status).toBe("PAID");
      await prisma.order.update({
        where: { orderNumber },
        data: { status: "SHIPPED", shippedAt: new Date() },
      });
      const stockBeforeRefund = (await baseProductSnapshot()).stock;
      const { markOrderRefundedByGateway } = await import("@/server/services/order.service");
      await markOrderRefundedByGateway(stale, "re_stale_shipped");
      expect((await baseProductSnapshot()).stock).toBe(stockBeforeRefund);
      expect((await prisma.order.findUniqueOrThrow({ where: { orderNumber } })).status).toBe(
        "REFUNDED",
      );
    } finally {
      await prisma.order.deleteMany({ where: { orderNumber } });
      await restoreBaseProduct(baseline);
    }
  });
});

describe("规格库存 Critical 修复回归", () => {
  it("存在 variants 但全部 inactive 时禁止下单", async () => {
    const slug = `${SUITE}-all-inactive`;
    const product = await prisma.product.create({
      data: {
        name: "All inactive variants",
        slug,
        sku: slug,
        description: "regression",
        price: 20,
        stock: 4,
        status: "ACTIVE",
        categoryId,
        attributes: [{ name: "Color", values: ["Black"], selectable: true }],
        variants: {
          create: [
            {
              attributes: [{ name: "Color", value: "Black" }],
              signature: "Color:Black",
              stock: 4,
              isActive: false,
            },
          ],
        },
      },
    });
    try {
      const res = await submitOrder([
        { productId: product.id, quantity: 1, attributes: [{ name: "Color", value: "Black" }] },
      ]);
      expect(res.status).toBe(400);
      expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(4);
    } finally {
      await prisma.order.deleteMany({ where: { items: { some: { productId: product.id } } } });
      await prisma.product.delete({ where: { id: product.id } });
    }
  });

  it("后台仅汇总 active variants 库存（create 与 update）", async () => {
    const slug = `${SUITE}-active-sum`;
    const { POST, PUT } = await import("@/app/api/admin/products/route").then(
      async (createModule) => ({
        POST: createModule.POST,
        PUT: (await import("@/app/api/admin/products/[id]/route")).PUT,
      }),
    );
    let id = "";
    try {
      const variants = [
        {
          attributes: [{ name: "Color", value: "Black" }],
          stock: 2,
          expectedStock: 2,
          isActive: true,
        },
        {
          attributes: [{ name: "Color", value: "White" }],
          stock: 5,
          expectedStock: 5,
          isActive: false,
        },
      ];
      const created = await callApi(POST, {
        method: "POST",
        cookies: cookiesOf(adminJar),
        body: {
          name: "Active stock sum",
          slug,
          sku: slug,
          price: 20,
          stock: 999,
          categoryId,
          status: "ACTIVE",
          attributes: [{ name: "Color", values: ["Black", "White"] }],
          variants,
        },
      });
      expect(created.status).toBe(200);
      const createdData = await getData<{ product: { id: string; stock: number } }>(created);
      id = createdData.product.id;
      expect(createdData.product.stock).toBe(2);
      const updated = await callApi(PUT, {
        method: "PUT",
        cookies: cookiesOf(adminJar),
        params: { id },
        body: { variants: variants.map((v) => ({ ...v, isActive: false })) },
      });
      expect(updated.status).toBe(200);
      expect((await getData<{ product: { stock: number } }>(updated)).product.stock).toBe(0);
    } finally {
      if (id) await prisma.product.deleteMany({ where: { id } });
    }
  });

  it("specStock 缺少任一被追踪维度时拒绝，完整组合正常扣减", async () => {
    const slug = `${SUITE}-required-specs`;
    const product = await prisma.product.create({
      data: {
        name: "Required specs",
        slug,
        sku: slug,
        description: "regression",
        price: 20,
        stock: 5,
        status: "ACTIVE",
        categoryId,
        attributes: [
          { name: "Color", values: ["Black", "White"] },
          { name: "Size", values: ["S", "M"] },
        ],
        specStock: { Color: { Black: 5, White: 5 }, Size: { S: 0, M: 5 } },
      },
    });
    try {
      expect((await submitOrder([{ productId: product.id, quantity: 1 }])).status).toBe(400);
      expect(
        (
          await submitOrder([
            { productId: product.id, quantity: 1, attributes: [{ name: "Color", value: "Black" }] },
          ])
        ).status,
      ).toBe(400);
      expect(
        (
          await submitOrder([
            {
              productId: product.id,
              quantity: 1,
              attributes: [
                { name: "Color", value: "Black" },
                { name: "Size", value: "S" },
              ],
            },
          ])
        ).status,
      ).toBe(400);
      const valid = await submitOrder([
        {
          productId: product.id,
          quantity: 1,
          attributes: [
            { name: "Color", value: "Black" },
            { name: "Size", value: "M" },
          ],
        },
      ]);
      expect(valid.status).toBe(200);
      const fresh = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
      expect(fresh.specStock).toEqual({ Color: { Black: 4, White: 5 }, Size: { S: 0, M: 4 } });
    } finally {
      await prisma.order.deleteMany({ where: { items: { some: { productId: product.id } } } });
      await prisma.product.delete({ where: { id: product.id } });
    }
  });
});
