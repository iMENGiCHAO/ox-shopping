import "server-only";
import type { Order, User } from "@prisma/client";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import type { MailData, MailTemplate } from "@/lib/mail";
import { prisma } from "@/lib/prisma";
import { formatMoney } from "@/lib/utils";
import { queueMail } from "@/server/services/mail-outbox.service";
import { createNotification, type NotificationInput } from "@/server/services/notification.service";

type CustomerUser = Pick<User, "name" | "email">;
type CustomerOrder = Pick<
  Order,
  "userId" | "orderNumber" | "contactEmail" | "accessToken" | "addressSnapshot"
>;
type RefundOrder = CustomerOrder & Pick<Order, "currency">;
type TrackingOrder = CustomerOrder & Pick<Order, "trackingCompany" | "trackingNumber">;

export interface RefundNotificationTarget {
  id: string;
  amount: unknown;
  order: RefundOrder;
  user: CustomerUser | null;
}

function orderUrl(order: Pick<Order, "orderNumber" | "accessToken">): string {
  const base = `${env.SITE_URL}/orders/${order.orderNumber}`;
  return order.accessToken ? `${base}?token=${encodeURIComponent(order.accessToken)}` : base;
}

function customerName(user: CustomerUser | null, order: CustomerOrder): string {
  const recipient = (order.addressSnapshot as { recipientName?: string } | null)?.recipientName;
  return user?.name.trim() || recipient?.trim() || "there";
}

/** Await durable queue/notification writes without rolling back the business decision. */
async function deliver<T extends MailTemplate>(input: {
  order: CustomerOrder;
  user: CustomerUser | null;
  template: T;
  data: MailData[T];
  notification: Omit<NotificationInput, "userId">;
}): Promise<void> {
  const work: Promise<unknown>[] = [];
  const to = input.order.contactEmail ?? input.user?.email ?? null;
  if (to) {
    work.push(queueMail({ to, template: input.template, data: input.data }));
  }
  if (input.order.userId) {
    work.push(createNotification({ ...input.notification, userId: input.order.userId }));
  }
  await Promise.all(
    work.map((task) =>
      task.catch((err) => {
        logger.error(
          { err, orderNumber: input.order.orderNumber, template: input.template },
          "顾客通知写入失败",
        );
      }),
    ),
  );
}

export async function notifyRefundStatus(
  refund: RefundNotificationTarget,
  opts: {
    status: string;
    statusText: string;
    statusTextEn: string;
    title: string;
    titleEn: string;
    note?: string;
    body?: string;
    bodyEn?: string;
  },
): Promise<void> {
  const amount = formatMoney(Number(refund.amount), refund.order.currency);
  const orderLink = `/orders/${refund.order.orderNumber}`;
  await deliver({
    order: refund.order,
    user: refund.user,
    template: "refund-update",
    data: {
      name: customerName(refund.user, refund.order),
      orderNumber: refund.order.orderNumber,
      statusText: opts.statusText,
      amount,
      note: opts.note,
      orderUrl: orderUrl(refund.order),
    },
    notification: {
      type: "refund",
      title: opts.title,
      titleEn: opts.titleEn,
      body:
        opts.body ??
        `订单 ${refund.order.orderNumber} 的退款 ${amount} 当前状态：${opts.statusText}。`,
      bodyEn:
        opts.bodyEn ??
        `Your refund of ${amount} for order ${refund.order.orderNumber} is ${opts.statusTextEn}.`,
      link: orderLink,
      meta: {
        orderNumber: refund.order.orderNumber,
        refundId: refund.id,
        amount: Number(refund.amount),
        status: opts.status,
      },
    },
  });
}

/** Called only after a refund outbox reaches its permanent FAILED/COMPLETED dead letter state. */
export async function notifyPermanentRefundFailure(refundId: string): Promise<void> {
  let refund;
  try {
    refund = await prisma.refund.findUnique({
      where: { id: refundId },
      include: { order: true, user: true },
    });
  } catch (err) {
    logger.error({ err, refundId }, "永久退款失败通知读取失败");
    return;
  }
  if (!refund || refund.status !== "FAILED") return;
  const amount = formatMoney(Number(refund.amount), refund.order.currency);
  await notifyRefundStatus(refund, {
    status: "FAILED",
    statusText: "退款失败，自动重试已停止",
    statusTextEn: "Refund failed; automatic retries have stopped",
    title: "退款失败，请联系客服",
    titleEn: "Refund failed; contact support",
    body: `订单 ${refund.order.orderNumber} 的退款 ${amount} 多次尝试仍未成功，已停止自动重试。请联系客服处理。`,
    bodyEn: `Your refund of ${amount} for order ${refund.order.orderNumber} did not succeed after multiple attempts. Automatic retries have stopped; please contact support.`,
  });
}

export async function notifyTrackingCorrection(order: TrackingOrder): Promise<void> {
  let user: CustomerUser | null = null;
  if (order.userId) {
    try {
      user = await prisma.user.findUnique({
        where: { id: order.userId },
        select: { name: true, email: true },
      });
    } catch (err) {
      logger.error({ err, orderNumber: order.orderNumber }, "物流通知读取用户失败");
    }
  }
  const trackingCompany = order.trackingCompany ?? "";
  const trackingNumber = order.trackingNumber ?? "";
  const orderLink = `/orders/${order.orderNumber}`;
  await deliver({
    order,
    user,
    template: "order-tracking-updated",
    data: {
      name: customerName(user, order),
      title: "物流信息已更新",
      body: `订单 ${order.orderNumber} 的物流信息已更新为 ${trackingCompany} ${trackingNumber}。`,
      ctaText: "查看订单",
      ctaUrl: orderUrl(order),
    },
    notification: {
      type: "order",
      title: "物流信息已更新",
      titleEn: "Tracking information updated",
      body: `订单 ${order.orderNumber} 的物流信息已更新为 ${trackingCompany} ${trackingNumber}。`,
      bodyEn: `Tracking for order ${order.orderNumber} was updated to ${trackingCompany} ${trackingNumber}.`,
      link: orderLink,
      meta: { orderNumber: order.orderNumber, trackingCompany, trackingNumber },
    },
  });
}
