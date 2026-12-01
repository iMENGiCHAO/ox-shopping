import { apiHandler, json, readJson } from "@/lib/api";
import { rateLimited } from "@/lib/errors";
import { RATE_LIMITS } from "@/lib/rate-limits";
import { rateLimit } from "@/lib/rate-limit";
import { requireAdmin } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { z } from "zod";
import { assertDistributionEnabled } from "@/server/services/distribution/http";
import { settleDueOrders, settleOrder } from "@/server/services/distribution";

export const runtime = "nodejs";

const schema = z.object({
  /** 指定订单号则强制结算该单（不受持有期限制，用于客诉加急） */
  orderId: z.string().trim().min(1).max(64).optional(),
});

/**
 * POST /api/admin/distribution/settle — 手动结算（P0-5）
 *
 * 为什么需要：持有期到期的自动结算由**进程内调度器**驱动，一旦 `CRON_ENABLED=false`
 * （或调度器异常），佣金会永远停在「在途」、分销商提不了现，而页面看不出任何异常。
 * 这里提供与调度器同一个幂等函数的**手动入口**，后台随点随结。
 */
export const POST = apiHandler(async (req) => {
  assertDistributionEnabled();
  const actor = await requireAdmin();
  // 后台分销写操作限流（安全审计 P0-1）：此前 22 个分销管理路由**零限流**，
  // 被盗的管理员会话可脚本化批量结算/冲正/提现审批（这些操作直接动钱）。
  // 键用管理员 userId 而不是 IP：多管理员可能共用出口 IP，按 IP 会互相挤占额度。
  const rl = await rateLimit({
    key: `admin-dist-write:${actor.id}`,
    ...RATE_LIMITS.adminDistWrite,
  });
  if (!rl.ok) throw rateLimited("Too many requests, please try again later");
  const input = await readJson(req, schema).catch(() => ({ orderId: undefined }));

  if (input.orderId) {
    const settled = await settleOrder(input.orderId);
    await audit({
      userId: actor.id,
      action: "DISTRIBUTION_MANUAL_SETTLE_ORDER",
      entity: "Order",
      entityId: input.orderId,
      meta: { settled },
      req,
    });
    return json({ ok: true, mode: "order", orderId: input.orderId, settled });
  }

  const result = await settleDueOrders();
  await audit({
    userId: actor.id,
    action: "DISTRIBUTION_MANUAL_SETTLE_DUE",
    meta: { ...result },
    req,
  });
  return json({ ok: true, mode: "due", ...result });
});
