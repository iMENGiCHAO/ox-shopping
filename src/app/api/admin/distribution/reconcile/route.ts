import { apiHandler, json } from "@/lib/api";
import { rateLimited } from "@/lib/errors";
import { RATE_LIMITS } from "@/lib/rate-limits";
import { rateLimit } from "@/lib/rate-limit";
import { requireAdmin } from "@/lib/auth/session";
import { assertDistributionEnabled } from "@/server/services/distribution/http";
import { reconcileDistribution } from "@/server/services/distribution";

export const runtime = "nodejs";

/**
 * POST /api/admin/distribution/reconcile — 手动触发对账补偿（运维/验收用）。
 * 与调度器每分钟跑的是同一个幂等函数：补归属、补佣金、冲正退款单、到期结算。
 */
export const POST = apiHandler(async () => {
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
  const result = await reconcileDistribution();
  return json({ ok: true, ...result });
});
