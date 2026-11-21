import { apiHandler, json, readJson } from "@/lib/api";
import { requireStaff } from "@/lib/auth/session";
import { invalidateProductsCache } from "@/lib/cache";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { categoryReorderSchema } from "@/lib/validations/product";
import { rateLimited } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limits";

export const runtime = "nodejs";

/** PUT /api/admin/categories/reorder — 分类排序 */
export const PUT = apiHandler(async (req) => {
  const actor = await requireStaff();
  // 后台写操作限流：单管理员 60 次/10 分钟（RATE_LIMITS.adminWrite）
  const rl = await rateLimit({
    key: `admin-write:${actor.id}`,
    ...RATE_LIMITS.adminWrite,
  });
  if (!rl.ok) throw rateLimited("Too many requests, please try again later");

  const input = await readJson(req, categoryReorderSchema);

  await prisma.$transaction(
    input.orderedIds.map((cid, i) =>
      prisma.category.update({ where: { id: cid }, data: { sortOrder: i } }),
    ),
  );

  await invalidateProductsCache();
  await audit({
    userId: actor.id,
    action: "ADMIN_CATEGORY_REORDER",
    entity: "Category",
    meta: { orderedIds: input.orderedIds },
    req,
  });
  return json({ ok: true });
});
