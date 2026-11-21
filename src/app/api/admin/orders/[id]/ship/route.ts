import { apiHandler, json, readJson } from "@/lib/api";
import { requireStaff } from "@/lib/auth/session";
import { getOrderById, updateOrderStatus } from "@/server/services/order.service";
import { serializeOrder } from "@/server/serializers";
import { shipOrderSchema } from "@/lib/validations/admin";
import { routeParam } from "@/app/api/_lib/params";
import { rateLimited } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limits";

export const runtime = "nodejs";

/** POST /api/admin/orders/[id]/ship — 发货 */
export const POST = apiHandler(async (req, ctx) => {
  const actor = await requireStaff();
  // 后台写操作限流：单管理员 60 次/10 分钟（RATE_LIMITS.adminWrite）
  const rl = await rateLimit({
    key: `admin-write:${actor.id}`,
    ...RATE_LIMITS.adminWrite,
  });
  if (!rl.ok) throw rateLimited("Too many requests, please try again later");

  const id = routeParam(ctx.params.id);
  const input = await readJson(req, shipOrderSchema);

  const order = await getOrderById(id);
  const updated = await updateOrderStatus(
    order,
    "SHIPPED",
    { id: actor.id, name: actor.name },
    { trackingCompany: input.trackingCompany, trackingNumber: input.trackingNumber },
  );

  return json({ order: serializeOrder(updated, { includeInternal: true }) });
});
