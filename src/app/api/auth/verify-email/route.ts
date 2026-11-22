import { apiHandler, json, readJson } from "@/lib/api";
import { badRequest } from "@/lib/errors";
import { verifyEmailToken } from "@/lib/auth/jwt";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { verifyEmailSchema } from "@/lib/validations/auth";

export const runtime = "nodejs";

/** POST /api/auth/verify-email */
export const POST = apiHandler(async (req) => {
  const input = await readJson(req, verifyEmailSchema);

  const payload = await verifyEmailToken(input.token, "verify-email");
  if (!payload) throw badRequest("This verification link is invalid or has expired");

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  // 安全审计：令牌必须与**当前**邮箱绑定。此前只取 payload.sub —— 用户换邮箱后
  // （user/email 路由会重置 emailVerified=false），旧邮箱收到的旧链接仍能把账号
  // 重新置为已验证，绕过「未验证不得下单」门控（24h 有效期内可重放）。
  if (user && payload.email && payload.email.toLowerCase() !== user.email.toLowerCase()) {
    throw badRequest("This verification link is invalid or has expired");
  }
  // 「完整已验证」= 布尔位与时间戳同时成立。存量 true-but-无时间戳 的行
  // （迁移不回填）尚未完成真实验证：持 fresh 有效令牌点击即视为补验，
  // 两个一起置上 —— 否则开启 REQUIRE_VERIFIED_EMAIL_FOR_CHECKOUT 后
  // 这批账号永远无法补救（resend/verify 都拒绝、下单被门控拦死）。
  const fullyVerified = user !== null && user.emailVerified && user.emailVerifiedAt !== null;
  if (user && !fullyVerified) {
    // 真实验证动作：布尔位与时间戳一起置上（Task 2 绑定决策）。
    // 已完整验证的行不动 emailVerifiedAt —— 不刷新、不伪造新的验证时间。
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: true, emailVerifiedAt: new Date() },
    });
  }

  await audit({
    userId: user?.id,
    action: "AUTH_EMAIL_VERIFY",
    entity: "User",
    entityId: user?.id,
    req,
  });
  return json({ ok: true });
});
