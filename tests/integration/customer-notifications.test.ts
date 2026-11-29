import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { callApi, login } from "../helpers/api";
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/lib/constants";

const { sendMailMock, createStripeRefundMock } = vi.hoisted(() => ({
  sendMailMock: vi.fn(),
  createStripeRefundMock: vi.fn(),
}));

vi.mock("@/lib/mail", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/mail")>();
  return { ...actual, sendMail: sendMailMock };
});

vi.mock("@/lib/payment/stripe", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/payment/stripe")>();
  return { ...actual, createStripeRefund: createStripeRefundMock };
});

const PREFIX = `notify-${Date.now()}-${Math.floor(Math.random() * 100_000)}`;
let sequence = 0;
let adminJar: { get: (name: string) => string | undefined };

function cookiesOf(jar: { get: (name: string) => string | undefined }) {
  const cookies: Record<string, string> = {};
  for (const name of [ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE]) {
    const value = jar.get(name);
    if (value) cookies[name] = value;
  }
  return cookies;
}

async function createOrderFixture(
  options: {
    guest?: boolean;
    status?: OrderStatus;
    paymentProvider?: string;
    paymentId?: string;
  } = {},
) {
  sequence += 1;
  const key = `${PREFIX}-${sequence}`;
  const guest = options.guest ?? false;
  const email = `${key}@example.com`;
  const user = guest
    ? null
    : await prisma.user.create({
        data: { email, passwordHash: "test-only", name: "Notification Customer" },
      });
  const order = await prisma.order.create({
    data: {
      orderNumber: key,
      userId: user?.id ?? null,
      contactEmail: guest ? email : null,
      accessToken: guest ? `${key}-access token` : null,
      status: options.status ?? "PAID",
      subtotal: 25,
      shippingFee: 0,
      tax: 0,
      discount: 0,
      total: 25,
      currency: "USD",
      exchangeRate: 1,
      addressSnapshot: { recipientName: guest ? "Guest Customer" : "Notification Customer" },
      paymentProvider: options.paymentProvider ?? "mock",
      paymentId: options.paymentId ?? null,
      trackingCompany: "Old Carrier",
      trackingNumber: "OLD-1234",
    },
  });
  return { order, user, email };
}

async function createRefundFixture(
  orderId: string,
  userId: string | null,
  status: "REQUESTED" | "APPROVED" = "REQUESTED",
) {
  sequence += 1;
  return prisma.refund.create({
    data: {
      orderId,
      userId,
      reason: "Customer notification regression",
      amount: 25,
      status,
      idempotencyKey: `${PREFIX}-refund-${sequence}`,
    },
  });
}

async function cleanFixtures() {
  await prisma.mailOutbox.deleteMany({ where: { to: { contains: PREFIX } } });
  await prisma.order.deleteMany({ where: { orderNumber: { startsWith: PREFIX } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } });
}

beforeAll(async () => {
  adminJar = (await login("admin@example.com", "Admin@123456")).jar;
});

beforeEach(async () => {
  sendMailMock.mockReset().mockResolvedValue({ delivered: true, channel: "resend" });
  createStripeRefundMock.mockReset();
  await cleanFixtures();
});

afterEach(cleanFixtures);

describe("customer refund and tracking notifications", () => {
  it("emits one success mail and one in-app notification across approval and terminal completion", async () => {
    const { order, user } = await createOrderFixture();
    const refund = await createRefundFixture(order.id, user!.id);
    const { PUT } = await import("@/app/api/admin/refunds/[id]/route");

    const response = await callApi(PUT, {
      method: "PUT",
      cookies: cookiesOf(adminJar),
      params: { id: refund.id },
      body: { decision: "approve", adminNote: "Approved" },
    });

    expect(response.status).toBe(200);
    await vi.waitFor(async () => {
      expect(await prisma.mailOutbox.count({ where: { to: { contains: PREFIX } } })).toBe(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(await prisma.notification.count({ where: { userId: user!.id } })).toBe(1);
  });

  it.each([{ guest: true }, { guest: false }])(
    "queues rejected-refund mail and notifies only account holders (guest=$guest)",
    async ({ guest }) => {
      const { order, user, email } = await createOrderFixture({ guest });
      const refund = await createRefundFixture(order.id, user?.id ?? null);
      const { PUT } = await import("@/app/api/admin/refunds/[id]/route");

      const response = await callApi(PUT, {
        method: "PUT",
        cookies: cookiesOf(adminJar),
        params: { id: refund.id },
        body: { decision: "reject", adminNote: "Not eligible" },
      });

      expect(response.status).toBe(200);
      const mail = await prisma.mailOutbox.findFirstOrThrow({
        where: { to: email, template: "refund-update" },
      });
      expect(mail.data).toMatchObject({
        orderNumber: order.orderNumber,
        statusText: "已拒绝",
        note: "Not eligible",
      });
      if (guest) {
        expect((mail.data as { orderUrl: string }).orderUrl).toContain(
          `?token=${encodeURIComponent(order.accessToken!)}`,
        );
      }
      expect(sendMailMock).toHaveBeenCalledTimes(1);
      expect(
        await prisma.notification.count({ where: { user: { email: { startsWith: PREFIX } } } }),
      ).toBe(guest ? 0 : 1);
    },
  );

  it("notifies the customer when the final refund retry permanently fails", async () => {
    const { order, user, email } = await createOrderFixture({
      paymentProvider: "stripe",
      paymentId: "pi_permanent_failure",
    });
    const refund = await createRefundFixture(order.id, user!.id, "APPROVED");
    await prisma.refundOutbox.create({
      data: {
        refundId: refund.id,
        uniqueKey: refund.idempotencyKey,
        status: "PENDING",
        attempts: 5,
        nextAttemptAt: new Date(0),
      },
    });
    createStripeRefundMock.mockRejectedValue(new Error("Gateway permanently unavailable"));
    const { processRefundOutboxItem } = await import("@/server/services/order.service");

    const result = await processRefundOutboxItem(refund.id);

    expect(result.state).toBe("FAILED");
    expect(
      await prisma.refundOutbox.findUniqueOrThrow({ where: { refundId: refund.id } }),
    ).toMatchObject({
      status: "COMPLETED",
      attempts: 6,
    });
    const mail = await prisma.mailOutbox.findFirstOrThrow({
      where: { to: email, template: "refund-update" },
    });
    expect(mail.data).toMatchObject({ orderNumber: order.orderNumber });
    expect((mail.data as { statusText: string }).statusText).toContain("失败");
    expect(
      await prisma.notification.findFirstOrThrow({ where: { userId: user!.id, type: "refund" } }),
    ).toMatchObject({
      title: "退款失败，请联系客服",
    });
  });

  it("queues a guest tracking correction with a usable guest order link", async () => {
    const { order, email } = await createOrderFixture({ guest: true, status: "SHIPPED" });
    const { PUT } = await import("@/app/api/admin/orders/[id]/tracking/route");

    const response = await callApi(PUT, {
      method: "PUT",
      cookies: cookiesOf(adminJar),
      params: { id: order.id },
      body: { trackingCompany: "New Carrier", trackingNumber: "NEW-5678" },
    });

    expect(response.status).toBe(200);
    const mail = await prisma.mailOutbox.findFirstOrThrow({
      where: { to: email, template: "order-tracking-updated" },
    });
    expect(mail.data).toMatchObject({
      title: "物流信息已更新",
    });
    expect((mail.data as { body: string }).body).toContain("New Carrier NEW-5678");
    expect((mail.data as { ctaUrl: string }).ctaUrl).toContain(
      `?token=${encodeURIComponent(order.accessToken!)}`,
    );
  });

  it("queues tracking mail and creates an in-app notification for an account order", async () => {
    const { order, user, email } = await createOrderFixture({ status: "PAID" });
    const { PUT } = await import("@/app/api/admin/orders/[id]/tracking/route");

    const response = await callApi(PUT, {
      method: "PUT",
      cookies: cookiesOf(adminJar),
      params: { id: order.id },
      body: { trackingCompany: "New Carrier", trackingNumber: "NEW-5678" },
    });

    expect(response.status).toBe(200);
    expect(
      await prisma.mailOutbox.findFirstOrThrow({
        where: { to: email, template: "order-tracking-updated" },
      }),
    ).toMatchObject({
      status: "SENT",
    });
    expect(
      await prisma.notification.findFirstOrThrow({ where: { userId: user!.id, type: "order" } }),
    ).toMatchObject({
      title: "物流信息已更新",
    });
  });
});
