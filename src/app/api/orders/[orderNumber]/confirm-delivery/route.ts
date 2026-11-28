import { apiHandler, json } from "@/lib/api";
import { badRequest } from "@/lib/errors";
import { requireOrderAccess, orderContact } from "@/server/services/order-access";
import { updateOrderStatus } from "@/server/services/order.service";
import { serializeOrder } from "@/server/serializers";
import { routeParam } from "@/app/api/_lib/params";

export const runtime = "nodejs";

/** POST /api/orders/[orderNumber]/confirm-delivery — 确认收货（游客单凭令牌） */
export const POST = apiHandler(async (req, ctx) => {
  const orderNumber = routeParam(ctx.params.orderNumber);
  const { order, user } = await requireOrderAccess(req, orderNumber);

  if (order.status !== "SHIPPED") throw badRequest("This order cannot be confirmed in its current state");
  // COD：DELIVERED 会写 paidAt 并结算佣金，但顾客「收到货」证明不了现金已回款。
  // 收款确认只能由管理员在后台执行（商业审计 Warning：顾客自助会伪造收款事实）。
  if (order.isCashOnDelivery) {
    throw badRequest("Cash-on-delivery orders are confirmed by the merchant after cash collection");
  }

  // actor 为 null 时表示「客户自助操作但无账号」，审计仍会记录动作
  const actor = user ? { id: user.id, name: user.name } : { id: order.id, name: orderContact(order).name };
  const updated = await updateOrderStatus(order, "DELIVERED", actor);
  return json({ order: serializeOrder(updated) });
});
