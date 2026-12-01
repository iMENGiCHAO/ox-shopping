import { apiHandler, json, readJson } from "@/lib/api";
import { badRequest, conflict, rateLimited } from "@/lib/errors";
import { issueSession, setAuthCookies, toSessionUser } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limits";
import { getClientIp } from "@/lib/server/utils-server";
import { completePendingRegistration } from "@/server/services/registration.service";
import { notifyAdmins } from "@/server/services/notification.service";
import { distributionBridge } from "@/server/services/distribution/bridge";
import { DIST_REF_COOKIE } from "@/lib/distribution/contract";
import { registerCompleteSchema } from "@/lib/validations/auth";

export const runtime = "nodejs";

/**
 * POST /api/auth/register/complete — 用邮件里的确认链接**真正建号**并登录
 *
 * 这是注册链路的落地点：`/api/auth/register` 只受理申请并把确认邮件排进持久
 * MailOutbox，账号在这里才被创建（详见 register/route.ts 顶部说明）。
 *
 * Task 2 绑定决策下的机密分布：确认链接里只有 32 字节 CSPRNG 不透明令牌
 * （库里只存其 SHA-256），口令哈希只落 pending_registrations —— URL / 访问日志 /
 * MailOutbox 里都没有任何口令材料。令牌 1 小时过期、只能消费一次。
 *
 * 三道闸门（registration.service 内实现）：
 *  1. 令牌必须能按 SHA-256 命中一条未过期申请 —— 原子消费：条件删除与建号同事务，
 *     并发双击同一链接只有一个赢家，重放一律拒绝；
 *  2. 必须再输一次注册时设置的口令 —— 防止**邮箱抢注**：
 *     若甲拿乙的邮箱注册，链接会发到乙手里；乙点开时不知道甲设的口令，
 *     就建不出账号，乙自己的邮箱仍然可以正常注册；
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

  const result = await completePendingRegistration(input.token, input.password);
  if (!result.ok) {
    if (result.reason === "wrong_password") {
      throw badRequest("Incorrect password, please try again.");
    }
    if (result.reason === "email_taken") {
      throw conflict("This email is already registered — please sign in.");
    }
    throw badRequest("This registration link is invalid or has expired.");
  }
  const user = result.user;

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
