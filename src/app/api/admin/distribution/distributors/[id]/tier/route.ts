import { apiHandler, json, readJson } from "@/lib/api";
import { rateLimited } from "@/lib/errors";
import { RATE_LIMITS } from "@/lib/rate-limits";
import { rateLimit } from "@/lib/rate-limit";
import { requireAdmin } from "@/lib/auth/session";
import { routeParam } from "@/app/api/_lib/params";
import { z } from "zod";
import { assertDistributionEnabled } from "@/server/services/distribution/http";
import { setDistributorTier } from "@/server/services/distribution";

export const runtime = "nodejs";

const schema = z.object({
  tier: z.coerce.number().int().min(0).max(10),
  note: z.string().trim().max(200).optional(),
});

/**
 * POST /api/admin/distribution/distributors/[id]/tier — 调整分销商等级（P2-15）。
 *
 * 等级只影响**之后**产生的佣金（按 `commission_rules.tierLevel` 命中差异化比例），
 * 历史流水不回算 —— 账本本来就是按当时的规则快照落库的。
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
  const userId = routeParam(ctx.params.id);
  const input = await readJson(req, schema);
  const result = await setDistributorTier({
    userId,
    tier: input.tier,
    actorId: actor.id,
    ...(input.note ? { note: input.note } : {}),
    req,
  });
  return json({ ok: true, ...result });
});
