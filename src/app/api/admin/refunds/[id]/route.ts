import { apiHandler, json, readJson } from "@/lib/api";
import { badRequest, notFound, rateLimited } from "@/lib/errors";
import { requireAdmin } from "@/lib/auth/session";
import { approveRefund } from "@/server/services/order.service";
import { notifyRefundStatus } from "@/server/services/customer-notification.service";
import { serializeRefund } from "@/server/serializers";
import { effectivePaymentMode } from "@/lib/env";
import { audit } from "@/lib/audit";
import { logPayment } from "@/server/services/payment-log.service";
import { prisma } from "@/lib/prisma";
import { sanitizePlainText } from "@/lib/sanitize";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limits";

export const runtime = "nodejs";

const refundDecisionSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  adminNote: z.string().trim().max(500).optional().nullable(),
});

/** PUT /api/admin/refunds/[id] — 审核；approve 只创建/推进 outbox，不冒充网关成功。 */
export const PUT = apiHandler(async (req, ctx) => {
  const actor = await requireAdmin();
  // 后台写操作限流：单管理员 60 次/10 分钟（RATE_LIMITS.adminWrite）
  const rl = await rateLimit({
    key: `admin-write:${actor.id}`,
    ...RATE_LIMITS.adminWrite,
  });
  if (!rl.ok) throw rateLimited("Too many requests, please try again later");

  const id = Array.isArray(ctx.params.id) ? ctx.params.id[0]! : ctx.params.id;
  const raw = await readJson(req, refundDecisionSchema);
  const input = {
    ...raw,
    adminNote: raw.adminNote
      ? (await sanitizePlainText(raw.adminNote)).trim().slice(0, 500) || null
      : null,
  };

  const refund = await prisma.refund.findUnique({
    where: { id },
    include: { order: { include: { items: true } }, user: true },
  });
  if (!refund) throw notFound("退款申请不存在");

  const refundProviderKey = refund.order.paymentProvider ?? effectivePaymentMode;

  if (input.decision === "approve") {
    const result = await approveRefund(refund.id, { adminNote: input.adminNote });
    const updated = await prisma.refund.findUniqueOrThrow({ where: { id: refund.id } });
    const succeeded = result.state === "SUCCEEDED";
    const permanentlyFailed =
      result.state === "FAILED" &&
      (
        await prisma.refundOutbox.findUnique({
          where: { refundId: refund.id },
          select: { status: true },
        })
      )?.status === "COMPLETED";
    const statusText = succeeded
      ? "已退款"
      : result.state === "FAILED"
        ? "退款失败，待重试"
        : "退款处理中";

    // 资金流水由 service 层（processRefundOutboxItem / markOrderRefundedByGateway）统一写，
    // 路由层不再重复记 refunded（商业审计 Warning：整单退款曾出现 3 条重复 PaymentLog）。
    if (!succeeded) {
      logger.error(
        {
          refundId: refund.id,
          orderId: refund.orderId,
          state: result.state,
          error: result.state === "FAILED" ? result.error : undefined,
        },
        "退款尚未成功，保留 outbox 重试且不冲正分销",
      );
    }

    // 成功终态已由 processRefundOutboxItem / markOrderRefundedByGateway 统一通知。
    // 永久失败由死信分支通知；路由只补充仍在处理的进展，避免终态重复。
    if (!succeeded && !permanentlyFailed) {
      await notifyRefundStatus(refund, {
        status: updated.status,
        statusText,
        statusTextEn:
          result.state === "FAILED" ? "Refund failed; retry pending" : "Refund processing",
        title: "退款处理中",
        titleEn: "Refund processing",
        note: input.adminNote ?? undefined,
      });
    }
    await audit({
      userId: actor.id,
      action: "REFUND_APPROVE",
      entity: "Refund",
      entityId: refund.id,
      meta: {
        orderNumber: refund.order.orderNumber,
        amount: Number(refund.amount),
        state: result.state,
      },
      req,
    });
    return json(
      { refund: serializeRefund(updated), state: result.state },
      { status: succeeded ? 200 : 202 },
    );
  }

  const rejected = await prisma.refund.updateMany({
    where: { id, status: "REQUESTED" },
    data: { status: "REJECTED", adminNote: input.adminNote ?? null },
  });
  if (rejected.count === 0) throw badRequest("该退款申请已处理，请勿重复操作");
  const updated = await prisma.refund.findUniqueOrThrow({ where: { id } });

  void logPayment({
    orderId: refund.orderId,
    provider: refundProviderKey,
    event: "refund_rejected",
    amount: Number(refund.amount),
    payload: { refundId: refund.id, admin: actor.email },
  });
  await notifyRefundStatus(refund, {
    status: "REJECTED",
    statusText: "已拒绝",
    statusTextEn: "Refund rejected",
    title: "退款申请被拒",
    titleEn: "Refund rejected",
    note: input.adminNote ?? undefined,
    body: `订单 ${refund.order.orderNumber} 的退款申请被拒绝${input.adminNote ? `（理由：${input.adminNote}）` : ""}。如有疑问请联系客服。`,
    bodyEn: `Your refund request for order ${refund.order.orderNumber} has been rejected${input.adminNote ? ` (reason: ${input.adminNote})` : ""}. Please contact support if you have questions.`,
  });
  await audit({
    userId: actor.id,
    action: "REFUND_REJECT",
    entity: "Refund",
    entityId: refund.id,
    meta: { orderNumber: refund.order.orderNumber },
    req,
  });
  return json({ refund: serializeRefund(updated) });
});
