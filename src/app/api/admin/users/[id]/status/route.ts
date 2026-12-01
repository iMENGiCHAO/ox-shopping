import { apiHandler, json, readJson } from "@/lib/api";
import { badRequest, notFound, rateLimited } from "@/lib/errors";
import { requireAdmin, revokeAllUserTokens, toSessionUser } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { userStatusSchema } from "@/lib/validations/admin";
import { routeParam } from "@/app/api/_lib/params";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limits";

export const runtime = "nodejs";

/** PUT /api/admin/users/[id]/status */
export const PUT = apiHandler(async (req, ctx) => {
  const actor = await requireAdmin();
  // 后台写操作限流：单管理员 60 次/10 分钟（RATE_LIMITS.adminWrite）
  const rl = await rateLimit({
    key: `admin-write:${actor.id}`,
    ...RATE_LIMITS.adminWrite,
  });
  if (!rl.ok) throw rateLimited("Too many requests, please try again later");

  const id = routeParam(ctx.params.id);
  const input = await readJson(req, userStatusSchema);

  if (id === actor.id && input.status === "DISABLED") {
    throw badRequest("不能禁用自己的账号");
  }

  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw notFound("用户不存在");

  const updated = await prisma.user.update({
    where: { id },
    data: { status: input.status },
  });
  if (input.status === "DISABLED") {
    await revokeAllUserTokens(id);
  }

  await audit({
    userId: actor.id,
    action: "ADMIN_USER_STATUS",
    entity: "User",
    entityId: id,
    meta: { to: input.status },
    req,
  });
  return json({ user: toSessionUser(updated) });
});
