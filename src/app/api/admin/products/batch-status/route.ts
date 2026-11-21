import { apiHandler, json, readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/session";
import { notifyRestock } from "@/server/services/notify-me.service";
import { invalidateProductsCache } from "@/lib/cache";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { batchStatusSchema } from "@/lib/validations/product";
import { rateLimited } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limits";

export const runtime = "nodejs";

/** POST /api/admin/products/batch-status — 批量改状态 */
export const POST = apiHandler(async (req) => {
  const actor = await requireAdmin();
  // 后台写操作限流：单管理员 60 次/10 分钟（RATE_LIMITS.adminWrite）
  const rl = await rateLimit({
    key: `admin-write:${actor.id}`,
    ...RATE_LIMITS.adminWrite,
  });
  if (!rl.ok) throw rateLimited("Too many requests, please try again later");

  const input = await readJson(req, batchStatusSchema);

  const result = await prisma.product.updateMany({
    where: { id: { in: input.ids } },
    data: { status: input.status },
  });

  // 批量上架：逐个触发到货通知（服务内部校验库存与规格匹配，未满足的自动跳过）
  if (input.status === "ACTIVE") {
    for (const id of input.ids) {
      void notifyRestock(id);
    }
  }

  await invalidateProductsCache();
  await audit({
    userId: actor.id,
    action: "ADMIN_PRODUCT_BATCH_STATUS",
    entity: "Product",
    meta: { ids: input.ids, status: input.status, updated: result.count },
    req,
  });
  return json({ updated: result.count });
});
