import { apiHandler, json, readJson } from "@/lib/api";
import { rateLimited } from "@/lib/errors";
import { RATE_LIMITS } from "@/lib/rate-limits";
import { rateLimit } from "@/lib/rate-limit";
import { requireAdmin } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { z } from "zod";
import { assertDistributionEnabled } from "@/server/services/distribution/http";
import { verifyAccountConsistency } from "@/server/services/distribution";

export const runtime = "nodejs";

const schema = z.object({ apply: z.boolean().default(false) });

/**
 * POST /api/admin/distribution/verify — 账户一致性对账（P0-6）
 *
 * 账户余额是**物化汇总**（列表页/提现校验读它），流水才是事实来源。
 * 本接口把两者对平：`apply=true` 时按流水推导值修复账户（幂等，可反复执行）。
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
  const input = await readJson(req, schema).catch(() => ({ apply: false }));

  const result = await verifyAccountConsistency({ apply: input.apply });
  await audit({
    userId: actor.id,
    action: input.apply ? "DISTRIBUTION_ACCOUNT_REPAIR" : "DISTRIBUTION_ACCOUNT_VERIFY",
    entity: "DistributorAccount",
    meta: {
      accounts: result.accounts,
      drifted: result.drifted.length,
      repaired: result.repaired,
    },
    req,
  });
  return json({ ok: true, ...result });
});
