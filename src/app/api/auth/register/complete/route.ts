import { apiHandler, json, readJson } from "@/lib/api";
import { badRequest, conflict, rateLimited } from "@/lib/errors";
import { verifyPassword } from "@/lib/auth/password";
import { verifyRegisterToken } from "@/lib/auth/jwt";
import { issueSession, setAuthCookies, toSessionUser } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limits";
import { getClientIp } from "@/lib/server/utils-server";
import { prisma } from "@/lib/prisma";
import { registerCompleteSchema } from "@/lib/validations/auth";
import { notifyAdmins } from "@/server/services/notification.service";
import { distributionBridge } from "@/server/services/distribution/bridge";
import { DIST_REF_COOKIE } from "@/lib/distribution/contract";

export const runtime = "nodejs";

/**
 * POST /api/auth/register/complete — 用邮件里的确认链接**真正建号**并登录
 *
 * 这是注册链路的落地点：`/api/auth/register` 只受理申请并发确认邮件，
 * 账号在这里才被创建（详见 register/route.ts 顶部说明）。
 *
 * 三道闸门：
 *  1. 令牌必须有效且未过期（且用途必须是 register —— 邮箱验证令牌不能拿来建号）；
 *  2. 必须再输一次注册时设置的口令 —— 防止**邮箱抢注**：
 *     若甲拿乙的邮箱注册，链接会发到乙手里；乙点开时不知道甲设的口令，
 *     就建不出账号，乙自己的邮箱仍然可以正常注册。
 *  3. 邮箱不得已存在（重复点击链接 / 他人抢注）→ 明确报错。
 *     注意：这条信息只会出现在**拿到链接的人**面前（即邮箱所有者），
 *     不会成为攻击者能用的枚举通道。
 */
export const POST = apiHandler(async (req) => {
  const input = await readJson(req, registerCompleteSchema);

  // 每个请求一次 bcrypt 比对 —— 不限流的话，攻击者可以拿垃圾令牌把 CPU 打满
  const rl = await rateLimit({
    key: `register-complete:${getClientIp(req)}`,
    ...RATE_LIMITS.registerComplete,
  });
  if (!rl.ok) throw rateLimited();

  const payload = await verifyRegisterToken(input.token);
  if (!payload) {
    throw badRequest("This registration link is invalid or has expired.");
  }

  // 口令复核：令牌里的 bcrypt 哈希 + 用户再输的明文，两者对上才算数
  const passwordOk = await verifyPassword(input.password, payload.passwordHash);
  if (!passwordOk) {
    throw badRequest("Incorrect password, please try again.");
  }

  // 邮箱是否已被占用：只有走到这一步（持有链接）的人才看得到这个结论
  const existing = await prisma.user.findUnique({ where: { email: payload.email } });
  if (existing) {
    throw conflict("This email is already registered — please sign in.");
  }

  // 建号：emailVerified 直接为 true —— 点开邮件链接本身就是邮箱归属的证明，
  // 不再需要「注册后再点一次验证链接」的第二步。
  let user;
  try {
    user = await prisma.user.create({
      data: {
        email: payload.email,
        name: payload.name,
        passwordHash: payload.passwordHash,
        role: "CUSTOMER",
        emailVerified: true,
      },
    });
  } catch (err) {
    // 并发双击同一个链接 → 唯一索引冲突（email 唯一）→ 按「已注册」处理
    const code = (err as { code?: string })?.code;
    if (code === "P2002") {
      throw conflict("This email is already registered — please sign in.");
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

  return res;
});
