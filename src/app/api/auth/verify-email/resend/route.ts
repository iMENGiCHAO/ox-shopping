import { apiHandler, json } from "@/lib/api";
import { badRequest } from "@/lib/errors";
import { requireUser } from "@/lib/auth/session";
import { signEmailToken } from "@/lib/auth/jwt";
import { queueMail } from "@/server/services/mail-outbox.service";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limits";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

/**
 * POST /api/auth/verify-email/resend — 登录用户重发验证邮件
 *
 * 注册时的验证邮件依赖邮件服务（Resend/SMTP/console），服务抖动或收件被吞时，
 * 用户走这里补发，而不是永远卡在「未验证」。已验证过的邮箱直接 400。
 */
export const POST = apiHandler(async (req) => {
  const user = await requireUser();

  // 限流：每用户 3 次 / 10 分钟（防滥用邮件通道）
  const rl = await rateLimit({ key: `verify-resend:${user.id}`, ...RATE_LIMITS.verifyResend });
  if (!rl.ok) throw badRequest("Too many requests, please try again later");

  const fresh = await prisma.user.findUnique({ where: { id: user.id } });
  if (!fresh) throw badRequest("Account not found");
  // 只拦截「完整已验证」（布尔位 + 时间戳同时成立）。存量 true-but-无时间戳 的行
  // （迁移不回填）必须允许重发 —— 否则它们既拿不到新验证邮件、点旧链接又被
  // verify 路由放过但无事可做，开启下单门控后永远无法补救。
  if (fresh.emailVerified && fresh.emailVerifiedAt !== null) {
    throw badRequest("This email is already verified");
  }

  const emailToken = await signEmailToken(
    { sub: fresh.id, email: fresh.email, purpose: "verify-email" },
    "verify-email",
  );
  await queueMail(
    {
      to: fresh.email,
      template: "verify-email",
      data: { name: fresh.name, link: `${env.SITE_URL}/auth/verify-email?token=${emailToken}` },
    },
    { deferFirstAttempt: true },
  );

  await audit({
    userId: fresh.id,
    action: "EMAIL_VERIFY_RESEND",
    entity: "User",
    entityId: fresh.id,
    req,
  });

  return json({ ok: true });
});
