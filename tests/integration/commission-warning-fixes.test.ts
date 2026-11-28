import { afterAll, describe, expect, it, vi } from "vitest";
import type { CommissionStatus, OrderStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  accrueForOrder,
  commissionBase,
  reversalRatioForOrder,
  reverseCommissionManually,
  settleOrder,
} from "@/server/services/distribution/commission.service";

vi.mock("@/lib/audit", () => ({ audit: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/server/services/distribution/notify.service", () => ({
  notifyCommissionReversed: vi.fn().mockResolvedValue(undefined),
  notifyCommissionSettled: vi.fn().mockResolvedValue(undefined),
}));

const SUITE = `commission-warning-${Date.now()}-${Math.random().toString(36).slice(2)}`;
let sequence = 0;

async function makeUser(tag: string) {
  sequence += 1;
  return prisma.user.create({
    data: {
      email: `${SUITE}-${sequence}-${tag}@test.local`,
      passwordHash: "integration-test-only",
      name: `Commission warning ${tag}`,
    },
  });
}

async function makeFreeShippingOrder(tag: string, refundedAmount?: number) {
  const buyer = await makeUser(tag);
  const coupon = await prisma.coupon.create({
    data: {
      code: `${SUITE}-${sequence}-${tag}`.toUpperCase(),
      type: "FREE_SHIPPING",
      value: 0,
      startsAt: new Date(Date.now() - 60_000),
      endsAt: new Date(Date.now() + 60_000),
    },
  });
  const order = await prisma.order.create({
    data: {
      orderNumber: `${SUITE}-${sequence}-${tag}`,
      userId: buyer.id,
      couponId: coupon.id,
      status: "PAID",
      subtotal: 100,
      shippingFee: 10,
      tax: 0,
      discount: 10,
      total: 100,
      currency: "CNY",
      addressSnapshot: {},
      paidAt: new Date(),
    },
  });
  if (refundedAmount != null) {
    await prisma.refund.create({
      data: {
        orderId: order.id,
        userId: buyer.id,
        reason: "Commission warning regression",
        amount: refundedAmount,
        status: "REFUNDED",
        idempotencyKey: `${SUITE}-${sequence}-${tag}-refund`,
      },
    });
  }
  return order;
}

async function makeCommissionFixture(input: {
  tag: string;
  status: OrderStatus;
  paidAt: Date | null;
  logStatus?: CommissionStatus;
  balance?: number;
  debt?: number;
}) {
  const buyer = await makeUser(`${input.tag}-buyer`);
  const payee = await makeUser(`${input.tag}-payee`);
  const order = await prisma.order.create({
    data: {
      orderNumber: `${SUITE}-${sequence}-${input.tag}`,
      userId: buyer.id,
      status: input.status,
      subtotal: 100,
      shippingFee: 0,
      tax: 0,
      discount: 0,
      total: 100,
      currency: "CNY",
      addressSnapshot: {},
      paidAt: input.paidAt,
    },
  });
  await prisma.distributorAccount.create({
    data: {
      userId: payee.id,
      balance: input.balance ?? 0,
      debt: input.debt ?? 0,
      totalCommission: input.logStatus === "SETTLED" ? 10 : 0,
    },
  });
  const log = await prisma.commissionLog.create({
    data: {
      orderId: order.id,
      fromUserId: buyer.id,
      toUserId: payee.id,
      level: 1,
      ratio: 10,
      amount: 10,
      amountCny: 10,
      amountSettle: 10,
      currency: "CNY",
      baseAmount: 100,
      status: input.logStatus ?? "PENDING",
      settledAt: input.logStatus === "SETTLED" ? new Date() : null,
    },
  });
  return { buyer, payee, order, log };
}

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: SUITE } } });
  await prisma.coupon.deleteMany({ where: { code: { startsWith: SUITE.toUpperCase() } } });
});

describe("免邮券与商品计佣基数", () => {
  it("运费减免不得从商品实付小计中扣除", async () => {
    const order = await makeFreeShippingOrder("base");
    const row = await prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      select: {
        subtotal: true,
        discount: true,
        shippingFee: true,
        coupon: { select: { type: true } },
      },
    });

    expect(commissionBase(row)).toBe(100);
  });

  it("部分退款不得先扣顾客未支付的免邮运费", async () => {
    const order = await makeFreeShippingOrder("partial-refund", 20);

    expect(await reversalRatioForOrder(order.id)).toBeCloseTo(0.2, 10);
  });

  it("真实计提流水保存不含运费减免的商品计佣基数", async () => {
    const order = await makeFreeShippingOrder("accrual");
    const payee = await makeUser("accrual-payee");
    await prisma.orderAttribution.create({
      data: {
        orderId: order.id,
        distributorId: payee.id,
        relationPathSnapshot: [{ userId: payee.id, depth: 1, tier: 0 }],
        ruleSnapshot: {
          capturedAt: new Date().toISOString(),
          rules: [
            {
              scopeType: "GLOBAL",
              scopeId: "",
              level: 1,
              mode: "RATIO",
              ratio: 10,
              fixedAmount: 0,
              tierLevel: 0,
              enabled: true,
            },
          ],
          config: {
            maxCommissionLevels: 1,
            maxTotalRatio: 30,
            selfPurchaseCommission: false,
            selfPurchaseCountForUpstream: true,
          },
        },
      },
    });

    await expect(accrueForOrder(order.id)).resolves.toEqual({ count: 1 });
    const log = await prisma.commissionLog.findFirstOrThrow({ where: { orderId: order.id } });
    expect(Number(log.baseAmount)).toBe(100);
  });
});

describe("人工直调 settleOrder 的订单门槛", () => {
  it.each([
    { status: "PROCESSING" as const, paidAt: null },
    { status: "PENDING_PAYMENT" as const, paidAt: null },
    { status: "CANCELLED" as const, paidAt: new Date() },
    { status: "REFUNDED" as const, paidAt: new Date() },
  ])("拒绝结算 $status 订单", async ({ status, paidAt }) => {
    const { order, log } = await makeCommissionFixture({
      tag: `reject-${status.toLowerCase()}`,
      status,
      paidAt,
    });

    await expect(settleOrder(order.id)).rejects.toMatchObject({ code: "CONFLICT" });
    const persisted = await prisma.commissionLog.findUniqueOrThrow({ where: { id: log.id } });
    expect(persisted.status).toBe("PENDING");
  });

  it.each(["PAID", "PROCESSING", "SHIPPED", "DELIVERED"] as const)(
    "允许已支付的 %s 订单按既有口径结算",
    async (status) => {
      const { order } = await makeCommissionFixture({
        tag: `accept-${status.toLowerCase()}`,
        status,
        paidAt: new Date(),
      });

      await expect(settleOrder(order.id)).resolves.toBe(1);
    },
  );
});

describe("人工资金路径的欠款台账", () => {
  it("人工冲正扣穿余额后重算 debt=max(0,-balance)", async () => {
    const { payee, log } = await makeCommissionFixture({
      tag: "manual-reverse-debt",
      status: "PAID",
      paidAt: new Date(),
      logStatus: "SETTLED",
    });

    await reverseCommissionManually({
      logId: log.id,
      amount: null,
      note: "Commission warning regression",
      actorId: payee.id,
    });

    const account = await prisma.distributorAccount.findUniqueOrThrow({
      where: { userId: payee.id },
    });
    expect(Number(account.balance)).toBe(-10);
    expect(Number(account.debt)).toBe(10);
  });

  it("后续人工结算允许抵扣欠款并同步降低 debt", async () => {
    const { payee, order } = await makeCommissionFixture({
      tag: "settle-offsets-debt",
      status: "PAID",
      paidAt: new Date(),
      balance: -15,
      debt: 15,
    });

    await expect(settleOrder(order.id)).resolves.toBe(1);
    const account = await prisma.distributorAccount.findUniqueOrThrow({
      where: { userId: payee.id },
    });
    expect(Number(account.balance)).toBe(-5);
    expect(Number(account.debt)).toBe(5);
  });
});
