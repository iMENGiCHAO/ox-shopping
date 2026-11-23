import { z } from "zod";
import { apiHandler, json, readJson } from "@/lib/api";
import { badRequest, rateLimited } from "@/lib/errors";
import { requireAdmin } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limits";
import { prisma } from "@/lib/prisma";
import { sanitizePlainText } from "@/lib/sanitize";
import { audit } from "@/lib/audit";
import { processRefundOutboxItem } from "@/server/services/order.service";
import { serializeRefund } from "@/server/serializers";
import { routeParam } from "@/app/api/_lib/params";

export const runtime = "nodejs";

const schema = z.object({ note: z.string().trim().min(5).max(500) });

/** POST /api/admin/refunds/[id]/confirm-offline — 确认 COD 现金已实际退回。 */
export const POST = apiHandler(async (req, ctx) => {
  const actor = await requireAdmin();
  const rl = await rateLimit({ key: `admin-write:${actor.id}`, ...RATE_LIMITS.adminWrite });
  if (!rl.ok) throw rateLimited("Too many requests, please try again later");

  const id = routeParam(ctx.params.id);
  const input = await readJson(req, schema);
  const note = (await sanitizePlainText(input.note)).trim().slice(0, 500);
  if (note.length < 5) throw badRequest("Offline confirmation note is required");

  // 条件更新即并发认领：只允许已送达 COD + 已批准 + 未确认的一笔被完成。
  const claimed = await prisma.refund.updateMany({
    where: {
      id,
      status: "APPROVED",
      offlineConfirmedAt: null,
      order: { isCashOnDelivery: true, status: "DELIVERED" },
    },
    data: {
      offlineConfirmedAt: new Date(),
      offlineConfirmedById: actor.id,
      offlineConfirmationNote: note,
    },
  });
  if (claimed.count !== 1) {
    throw badRequest("This refund cannot be confirmed offline in its current state");
  }

  const before = await prisma.refund.findUniqueOrThrow({
    where: { id },
    include: { order: { select: { orderNumber: true } } },
  });
  const result = await processRefundOutboxItem(id);
  const updated = await prisma.refund.findUniqueOrThrow({ where: { id } });
  await audit({
    userId: actor.id,
    action: "REFUND_OFFLINE_CONFIRM",
    entity: "Refund",
    entityId: id,
    meta: { orderNumber: before.order.orderNumber, note, state: result.state },
    req,
  });
  return json(
    { refund: serializeRefund(updated), state: result.state },
    { status: result.state === "SUCCEEDED" ? 200 : 202 },
  );
});
