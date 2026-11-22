import { apiHandler, json, readJson } from "@/lib/api";
import { badRequest, conflict, rateLimited } from "@/lib/errors";
import { hashPassword, verifyPassword, DUMMY_PASSWORD_HASH } from "@/lib/auth/password";
import { issueSession, setAuthCookies, toSessionUser } from "@/lib/auth/session";
import { signEmailToken } from "@/lib/auth/jwt";
import { queueMail } from "@/server/services/mail-outbox.service";
import { createPendingRegistration } from "@/server/services/registration.service";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limits";
import { getClientIp } from "@/lib/server/utils-server";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { registerSchema } from "@/lib/validations/auth";
import { notifyAdmins } from "@/server/services/notification.service";
import { distributionBridge } from "@/server/services/distribution/bridge";
import { DIST_REF_COOKIE } from "@/lib/distribution/contract";

export const runtime = "nodejs";

/**
 * POST /api/auth/register — 注册
 *
 * ## 两种模式（由 `REGISTER_REQUIRE_EMAIL_VERIFICATION` 切换）
 *
 * **默认（注册即用）**：建号 + 立刻下发会话 → 顾客提交后直接登录、能逛能加购能下单。
 * 这是 B2C 电商的主流形态（Shopify / 淘宝 / 京东都是如此）：注册是漏斗最上游，
 * 多一步「去邮箱点链接」会实打实砸转化。
 *
 * **严格模式（零邮箱枚举）**：只受理申请并发确认邮件，账号在
 * `POST /api/auth/register/complete` 核对口令后才创建。此时「邮箱是否已注册」
 * 在接口层没有任何信号（状态码/响应体/Cookie 三者都统一）。
 *
 * ## 默认模式下的邮箱枚举风险怎么控
 *
 * 默认模式必须承认一个取舍：**「该邮箱已注册」这个提示本身就是枚举信号**
 * （与登录 dummy-hash、找回密码统一回执的口径不一致）。
 * 之所以可接受，是因为它已被压到「不可批量利用」：
 *   1. **按 IP 限流** 3 次/分钟 + 全站熔断 100 次/小时；
 *   2. **按邮箱限流** 3 次/小时 —— 同一邮箱每小时最多试 3 次（新增，见 RATE_LIMITS.registerEmail）；
 *   3. **耗时对齐**：已存在分支也跑一次同成本 bcrypt，堵住时序侧信道；
 *   4. **审计留痕**：AUTH_REGISTER_CONFLICT 记录每次撞库，异常模式可被事后发现；
 *   5. **文案不硬报**：返回的是「该邮箱已注册，请登录或重置密码」的引导，
 *      前端直接把顾客送到登录页 —— 枚举者拿到的信息量与撞库成本都被压到最低。
 * 真实电商里这一档是行业惯例（同样的接口在淘宝/京东都存在），
 * 真要零枚举就用严格模式，代价是顾客要多点一次邮件。
 */
export const POST = apiHandler(async (req) => {
  const input = await readJson(req, registerSchema);

  // 蜜罐拦截：隐藏字段被填 = 脚本自动提交，按普通校验失败口径静默拒绝（不暴露拦截原因）
  if (input.company) {
    throw badRequest("Invalid registration details, please refresh the page and try again");
  }

  // 限流 1：单 IP 3 次/分钟（防单点刷）+ 全站熔断 100 次/小时（防 IP 池批量灌水）。
  // 熔断只对「通过单桶检查」的请求计数，避免单个 IP 把全站额度当成锁死端点的武器。
  const rl = await rateLimit({
    key: `register:${getClientIp(req)}`,
    ...RATE_LIMITS.register,
  });
  if (!rl.ok) throw rateLimited();

  // 限流 2：单邮箱 3 次/小时 —— 默认模式下这是枚举探测的主要闸门：
  // 拿一批邮箱逐个试，每个邮箱每小时也只碰得到 3 次。
  const rlEmail = await rateLimit({
    key: `register-email:${input.email}`,
    ...RATE_LIMITS.registerEmail,
  });
  if (!rlEmail.ok) throw rateLimited();

  // ─────────────────────────────────────────────────────────────
  // 严格模式：统一回执 + 邮件确认建号（零枚举）
  //
  // Task 2 绑定决策：口令哈希**只进数据库**（pending_registrations）；
  // 确认链接里只带 32 字节 CSPRNG 不透明令牌，库里只存它的 SHA-256 ——
  // URL / 访问日志 / MailOutbox 里都没有任何口令材料，1 小时过期、一次性。
  // ─────────────────────────────────────────────────────────────
  if (env.REGISTER_REQUIRE_EMAIL_VERIFICATION) {
    const passwordHash = await hashPassword(input.password);
    const token = await createPendingRegistration({
      email: input.email,
      name: input.name,
      passwordHash,
    });

    // 确认邮件走持久 MailOutbox（先落库再发送）：进程在发送前崩溃也有 cron
    // 重试兜底，注册申请不因邮件服务抖动而丢失。
    // 邮件服务异常不能让注册 500 —— queueMail 内部吞错并排队重试；这里再
    // 兜一层审计记录（账号本来就没建，用户重新提交一次即可拿到新链接）。
    try {
      await queueMail({
        to: input.email,
        template: "register-confirm",
        data: { name: input.name, link: `${env.SITE_URL}/auth/register/complete?token=${token}` },
      });
    } catch (mailErr) {
      await audit({
        action: "EMAIL_SEND_FAILED",
        entity: "User",
        meta: { template: "register-confirm", reason: String(mailErr).slice(0, 200) },
        req,
      });
    }

    // 只记录「有人提交了注册申请」，不记录账号创建 —— 账号在完成环节才落地。
    await audit({
      action: "AUTH_REGISTER_REQUESTED",
      entity: "User",
      meta: { email: input.email },
      req,
    });

    // 统一回执：状态码与响应体对「已注册 / 未注册」两种情况完全一致。
    return json({
      ok: true,
      message: "If this email can be registered, we have sent you a confirmation link.",
    });
  }

  // ─────────────────────────────────────────────────────────────
  // 默认模式：注册即用（建号 + 自动登录）
  // ─────────────────────────────────────────────────────────────
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    // 耗时对齐：失败分支也跑一次同成本 bcrypt，堵住时序侧信道
    // （与登录路由的 dummy hash 同款思路）。
    await verifyPassword(input.password, DUMMY_PASSWORD_HASH);
    await audit({
      action: "AUTH_REGISTER_CONFLICT",
      entity: "User",
      entityId: existing.id,
      meta: { email: input.email },
      req,
    });
    throw conflict("This email is already registered — please sign in or reset your password.");
  }

  const passwordHash = await hashPassword(input.password);
  let user;
  try {
    user = await prisma.user.create({
      data: {
        email: input.email,
        name: input.name,
        passwordHash,
        role: "CUSTOMER",
        // Task 2 绑定决策：注册时填写的邮箱**不再伪装成已验证** ——
        // emailVerified=false / emailVerifiedAt=null 是真实的邮箱状态；
        // 验证邮件在下方进持久队列，点 /auth/verify-email 链接后才置为已验证。
        // 默认模式下单不被邮箱门控拦住（REQUIRE_VERIFIED_EMAIL_FOR_CHECKOUT
        // 默认 false —— 顾客当场就能逛能买，注册漏斗不加摩擦）。
        emailVerified: false,
        emailVerifiedAt: null,
      },
    });
  } catch (err) {
    // 并发双击同一邮箱 → 唯一索引冲突（P2002）→ 与「已存在」同一口径
    if ((err as { code?: string })?.code === "P2002") {
      await verifyPassword(input.password, DUMMY_PASSWORD_HASH);
      throw conflict("This email is already registered — please sign in or reset your password.");
    }
    throw err;
  }

  const tokens = await issueSession(user);
  const res = json({ user: toSessionUser(user) });
  setAuthCookies(res, tokens);

  await audit({ userId: user.id, action: "AUTH_REGISTER", entity: "User", entityId: user.id, req });

  // 站内消息：通知所有管理员有新用户注册（不静默）
  void notifyAdmins({
    type: "system",
    title: "新用户注册",
    titleEn: "New user registered",
    body: `新用户 ${user.name}（${user.email}）刚刚注册。`,
    bodyEn: `New user ${user.name} (${user.email}) just registered.`,
    link: "/admin/users",
    meta: { userId: user.id, email: user.email },
  });

  // 分销（隔离模块）：按推广 cookie 绑定推广人 —— 走 bridge 接口，
  // 内部自带开关与异常隔离，分销出任何问题都不会影响注册结果。
  await distributionBridge.onUserRegistered({
    userId: user.id,
    refCookie: req.cookies.get(DIST_REF_COOKIE)?.value ?? null,
    req,
  });

  // 排队验证邮件（持久 MailOutbox，先落库再发送）：emailVerified=false 是真实状态，
  // 用户点 /auth/verify-email?token=… 链接后 verify-email 路由才置 true + 时间戳。
  // queueMail 永不抛异常（内部已吞错排队重试），安全地 fire-and-forget。
  const emailToken = await signEmailToken(
    { sub: user.id, email: user.email, purpose: "verify-email" },
    "verify-email",
  );
  void queueMail({
    to: user.email,
    template: "verify-email",
    data: { name: user.name, link: `${env.SITE_URL}/auth/verify-email?token=${emailToken}` },
  });

  return res;
});
