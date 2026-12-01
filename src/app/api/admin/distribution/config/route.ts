import { apiHandler, json, readJson } from "@/lib/api";
import { rateLimited } from "@/lib/errors";
import { RATE_LIMITS } from "@/lib/rate-limits";
import { rateLimit } from "@/lib/rate-limit";
import { requireAdmin } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { distributionConfigSchema } from "@/lib/validations/distribution";
import { assertDistributionEnabled } from "@/server/services/distribution/http";
import {
  ensureDefaultCommissionRules,
  getDistributionConfig,
  saveDistributionConfig,
} from "@/server/services/distribution";

export const runtime = "nodejs";

/** GET /api/admin/distribution/config — 分销策略配置（缺失项回落默认口径） */
export const GET = apiHandler(async () => {
  assertDistributionEnabled();
  await requireAdmin();
  const [config, ruleCount] = await Promise.all([
    getDistributionConfig(),
    ensureDefaultCommissionRules().then(() => true),
  ]);
  return json({ config, defaultRulesEnsured: ruleCount });
});

/** PUT /api/admin/distribution/config — 修改分销策略（层级上限/绑定规则/持有期/提现门槛…） */
export const PUT = apiHandler(async (req) => {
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
  const input = await readJson(req, distributionConfigSchema);
  const config = await saveDistributionConfig(input);
  await audit({
    userId: actor.id,
    action: "DISTRIBUTION_CONFIG_UPDATE",
    entity: "SiteSetting",
    entityId: "distribution",
    meta: { ...input },
    req,
  });
  return json({ config });
});
