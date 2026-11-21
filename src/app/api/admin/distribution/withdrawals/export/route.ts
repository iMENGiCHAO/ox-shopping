import { apiHandler } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limits";
import { rateLimited } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { assertDistributionEnabled } from "@/server/services/distribution/http";
import { exportWithdrawRows } from "@/server/services/distribution";
import { normalizeRows, toCsv } from "@/lib/csv";
import type { WithdrawStatus } from "@prisma/client";

export const runtime = "nodejs";

const STATES = new Set(["PENDING", "APPROVED", "PAID", "REJECTED"]);

/**
 * GET /api/admin/distribution/withdrawals/export — 提现记录导出 CSV（P1-8）
 * 线下打款需要拿这份表去财务/银行，因此包含收款人实名与收款方式。
 */
// 用 apiHandler 包装：限流/鉴权抛出的 ApiError 要变成规范 JSON 响应（429/403），
// 而不是裸 handler 里的未捕获异常 → 500。CSV 响应体原样透传。
export const GET = apiHandler(async (req) => {
  assertDistributionEnabled();
  const actor = await requireAdmin();
  // PII 导出限流（安全审计 P0-2）：本导出含收款人实名与收款方式，
  // 必须与 /api/admin/orders/export 同一口径 —— 单管理员 4 次/10 分钟。
  const rl = await rateLimit({
    key: `admin-export:${actor.id}`,
    ...RATE_LIMITS.adminExport,
  });
  if (!rl.ok) throw rateLimited("Export limit reached — please retry in a few minutes");

  const statusRaw = new URL(req.url).searchParams.get("status");
  const status = statusRaw && STATES.has(statusRaw) ? (statusRaw as WithdrawStatus) : undefined;

  const { rows, total, truncated } = await exportWithdrawRows(status ? { status } : {});
  // 权限审计补痕：导出含收款人实名/收款方式 PII，外带必须留痕
  // （与 /api/admin/orders/export 同一口径 —— 此前本路由既无审计也无限流）。
  await audit({
    userId: actor.id,
    action: "DISTRIBUTION_WITHDRAW_EXPORT",
    entity: "DistributionWithdraw",
    entityId: "batch",
    meta: { rows: rows.length, total, truncated: Boolean(truncated), status: status ?? null },
    req,
  });
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(toCsv(normalizeRows(rows)), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      // 截断可见（P1 修复）：文件名带 -partial + 回传总数（见佣金导出同款说明）
      "Content-Disposition": `attachment; filename="distribution-withdrawals-${stamp}${
        truncated ? "-partial" : ""
      }.csv"`,
      "X-Export-Total": String(total),
      "X-Export-Truncated": truncated ? "true" : "false",
      "Cache-Control": "no-store",
    },
  });
});
