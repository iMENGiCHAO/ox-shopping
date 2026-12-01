import { z } from "zod";
import { apiHandler, json, readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { listAdminChannels, setChannelEnabled } from "@/lib/payment/channel.service";
import { routeParam } from "@/app/api/_lib/params";
import { rateLimited } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limits";

export const runtime = "nodejs";

const statusSchema = z.object({ enabled: z.boolean() });

/** PATCH /api/admin/payment-channels/[id]/status — 启用 / 禁用 */
export const PATCH = apiHandler(async (req, ctx) => {
  const actor = await requireAdmin();
  // 后台写操作限流：单管理员 60 次/10 分钟（RATE_LIMITS.adminWrite）
  const rl = await rateLimit({
    key: `admin-write:${actor.id}`,
    ...RATE_LIMITS.adminWrite,
  });
  if (!rl.ok) throw rateLimited("Too many requests, please try again later");

  const id = routeParam(ctx.params.id);
  const { enabled } = await readJson(req, statusSchema);

  await setChannelEnabled(id, enabled);

  await audit({
    userId: actor.id,
    action: enabled ? "PAYMENT_CHANNEL_ENABLE" : "PAYMENT_CHANNEL_DISABLE",
    entity: "PaymentChannel",
    entityId: id,
    req,
  });

  return json({ channels: await listAdminChannels() });
});