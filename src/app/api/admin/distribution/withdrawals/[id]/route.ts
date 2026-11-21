import { apiHandler, json, readJson } from "@/lib/api";
import { rateLimited } from "@/lib/errors";
import { RATE_LIMITS } from "@/lib/rate-limits";
import { rateLimit } from "@/lib/rate-limit";
import { requireAdmin } from "@/lib/auth/session";
import { routeParam } from "@/app/api/_lib/params";
import { withdrawAuditSchema } from "@/lib/validations/distribution";
import { assertDistributionEnabled } from "@/server/services/distribution/http";
import { auditWithdraw } from "@/server/services/distribution";

export const runtime = "nodejs";

/**
 * POST /api/admin/distribution/withdrawals/[id] — 处理提现：
 *   approve 审核通过（待打款） / paid 已线下打款（核销冻结） / reject 驳回（解冻退回余额）
 */
export const POST = apiHandler(async (req, ctx) => {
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
  const id = routeParam(ctx.params.id);
  const input = await readJson(req, withdrawAuditSchema);

  const result = await auditWithdraw({
    id,
    action: input.action,
    actorId: actor.id,
    ...(input.note ? { note: input.note } : {}),
    ...(input.payNote ? { payNote: input.payNote } : {}),
    req,
  });
  return json({ ok: true, ...result });
});
