import { createHash } from "node:crypto";
import { describe, expect, it, beforeAll, afterAll, vi } from "vitest";
import { callApi, getData, CookieJar, testClientKey } from "../helpers/api";
import { prisma } from "@/lib/prisma";
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/lib/constants";

/**
 * 注册「严格模式」（REGISTER_REQUIRE_EMAIL_VERIFICATION=true）——
 * 「统一回执 + 邮件确认建号」，接口层**零邮箱枚举**。
 *
 * 为什么单独一个文件：默认模式是「注册即用」（顾客零摩擦，见 auth.test.ts），
 * 严格模式要用环境变量切换，且模块级 env 解析发生在 import 时，
 * 所以必须 `vi.resetModules()` 后再动态 import 路由。
 *
 * Task 2 绑定决策下的确认流程：
 *   - 申请落 PendingRegistration：**口令哈希只进数据库**；
 *   - 确认链接里只有 32 字节 CSPRNG 不透明令牌（库里只存其 SHA-256），1 小时过期；
 *   - 确认邮件走持久 MailOutbox（先落库再发送，失败有重试兜底）；
 *   - 完成注册 = 原子「消费申请 + 建号」，令牌一次性。
 *
 * 覆盖：
 *   1. 已注册邮箱 vs 未注册邮箱 → 状态码、响应体、Cookie 三者完全一致；
 *   2. 申请阶段不落 users、不下发会话；确认链接不含口令哈希；
 *   3. 完成注册才真正建号（口令对不上建不出号 —— 防邮箱抢注），令牌只能消费一次；
 *   4. 过期令牌拒绝；完成后 emailVerified=true 且 emailVerifiedAt 非空。
 */
const unique = () => `strict-${Date.now()}-${Math.floor(Math.random() * 1e6)}@test.local`;

const sha256Hex = (input: string): string => createHash("sha256").update(input).digest("hex");

/**
 * 清理本用例的三类数据。pendingRegistration 表在 Task 2 迁移之后才存在，
 * 用可选链容忍模型缺席（RED 阶段旧 Prisma Client 上没有它）。
 */
async function cleanup(email: string) {
  await prisma.user.deleteMany({ where: { email } });
  const models = prisma as unknown as Record<
    string,
    { deleteMany(query: unknown): Promise<unknown> } | undefined
  >;
  await models.mailOutbox?.deleteMany({ where: { to: email } });
  await models.pendingRegistration?.deleteMany({ where: { email } });
}

/** 严格模式注册后，从持久 MailOutbox 的确认链接里取不透明令牌 */
async function outboxToken(email: string): Promise<string> {
  const row = await prisma.mailOutbox.findFirst({
    where: { to: email, template: "register-confirm" },
    orderBy: { createdAt: "desc" },
  });
  if (!row) throw new Error("register-confirm 确认邮件未进入 MailOutbox（严格注册必须先落队列）");
  const link = (row.data as { link?: string }).link ?? "";
  return new URL(link).searchParams.get("token") ?? "";
}

async function resetRegisterLimits(email: string) {
  const { resetRateLimit } = await import("@/lib/rate-limit");
  for (const ip of ["unknown", "127.0.0.1", testClientKey()]) {
    await resetRateLimit(`register:${ip}`);
    await resetRateLimit(`register-complete:${ip}`);
  }
  await resetRateLimit("register:__global__");
  await resetRateLimit(`register-email:${email}`);
}

describe("注册严格模式（零邮箱枚举）", () => {
  beforeAll(() => {
    vi.stubEnv("REGISTER_REQUIRE_EMAIL_VERIFICATION", "true");
    vi.resetModules();
  });

  afterAll(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("已注册 / 未注册邮箱的注册响应完全一致，且不落库、不下发会话", async () => {
    const { POST: registerPost } = await import("@/app/api/auth/register/route");
    const { hashPassword } = await import("@/lib/auth/password");

    const existingEmail = unique();
    const freshEmail = unique();

    // 先造一个「已注册」的账号
    await prisma.user.create({
      data: {
        email: existingEmail,
        name: "已存在",
        passwordHash: await hashPassword("User@123456"),
        role: "CUSTOMER",
        emailVerified: true,
      },
    });

    for (const email of [existingEmail, freshEmail]) {
      await resetRegisterLimits(email);
    }

    const existingRes = await callApi(registerPost, {
      method: "POST",
      body: { email: existingEmail, name: "再注册一次", password: "User@123456" },
    });
    const freshRes = await callApi(registerPost, {
      method: "POST",
      body: { email: freshEmail, name: "新来的", password: "User@123456" },
    });

    // 状态码一致
    expect(existingRes.status).toBe(freshRes.status);
    // 响应体逐字节一致
    expect(await existingRes.clone().text()).toBe(await freshRes.clone().text());
    // 都不下发会话 Cookie
    const existingJar = new CookieJar();
    existingJar.absorb(existingRes);
    const freshJar = new CookieJar();
    freshJar.absorb(freshRes);
    expect(existingJar.get(ACCESS_TOKEN_COOKIE)).toBeUndefined();
    expect(freshJar.get(REFRESH_TOKEN_COOKIE)).toBeUndefined();
    expect(freshJar.get(ACCESS_TOKEN_COOKIE)).toBeUndefined();
    expect(freshJar.get(REFRESH_TOKEN_COOKIE)).toBeUndefined();

    // 申请阶段不落 users 表
    expect(await prisma.user.findUnique({ where: { email: freshEmail } })).toBeNull();

    await cleanup(existingEmail);
    await cleanup(freshEmail);
  });

  it("确认链接只带 32 字节不透明令牌：URL 与库里都不含口令哈希，1 小时过期", async () => {
    const { POST: registerPost } = await import("@/app/api/auth/register/route");
    const email = unique();
    const password = "User@123456";
    await resetRegisterLimits(email);

    const res = await callApi(registerPost, {
      method: "POST",
      body: { email, name: "严格模式", password },
    });
    expect(res.status).toBe(200);

    // 确认邮件必须先进持久 MailOutbox（先落库再发送，进程崩溃也有重试兜底）
    const outbox = await prisma.mailOutbox.findFirst({
      where: { to: email, template: "register-confirm" },
      orderBy: { createdAt: "desc" },
    });
    expect(outbox).not.toBeNull();
    const link = (outbox!.data as { link?: string }).link ?? "";
    const token = new URL(link).searchParams.get("token") ?? "";

    // 32 字节 CSPRNG → base64url 恰为 43 字符；且不是 JWT（无点分段）
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // URL 只有一个 token 参数：口令哈希（以及任何口令材料）不进 URL
    expect([...new URL(link).searchParams.keys()]).toEqual(["token"]);
    expect(link).not.toContain("password");
    expect(link).not.toContain(password);

    // 待建号申请落库：口令哈希只存 DB（bcrypt，非明文）；库里只有令牌的 SHA-256
    const pending = await prisma.pendingRegistration.findUnique({ where: { email } });
    expect(pending).not.toBeNull();
    expect(pending!.passwordHash.startsWith("$2")).toBe(true);
    expect(link).not.toContain(pending!.passwordHash);
    expect(pending!.tokenHash).toBe(sha256Hex(token));

    // 1 小时过期（留 5 分钟钟摆容差）
    const ttlMs = (pending!.expiresAt as Date).getTime() - Date.now();
    expect(ttlMs).toBeGreaterThan(55 * 60 * 1000);
    expect(ttlMs).toBeLessThanOrEqual(61 * 60 * 1000);

    // 申请阶段不建号
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();

    await cleanup(email);
  });

  it("口令对不上建不出号；口令对了建号 + 会话 + 真实验证时间戳", async () => {
    const { POST: registerPost } = await import("@/app/api/auth/register/route");
    const { POST: completePost } = await import("@/app/api/auth/register/complete/route");
    const email = unique();
    await resetRegisterLimits(email);

    await callApi(registerPost, {
      method: "POST",
      body: { email, name: "严格模式", password: "User@123456" },
    });
    const token = await outboxToken(email);

    // 口令不对 → 建不出号（防邮箱抢注）
    const wrong = await callApi(completePost, {
      method: "POST",
      body: { token, password: "Wrong@123456" },
    });
    expect(wrong.status).toBe(400);
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();

    // 口令对 → 建号 + 下发会话
    const ok = await callApi(completePost, {
      method: "POST",
      body: { token, password: "User@123456" },
    });
    expect(ok.status).toBe(200);
    const data = (await getData(ok)) as { user: { email: string; role: string } };
    expect(data.user.email).toBe(email);
    expect(data.user.role).toBe("CUSTOMER");
    const jar = new CookieJar();
    jar.absorb(ok);
    expect(jar.get(ACCESS_TOKEN_COOKIE)).toBeTruthy();

    // 点开邮件链接本身就是邮箱归属证明：true + 非空时间戳（两者一起置上）
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.emailVerified).toBe(true);
    expect(user.emailVerifiedAt).not.toBeNull();

    await cleanup(email);
  });

  it("令牌只能消费一次：重放同一确认链接被拒，不建第二个号", async () => {
    const { POST: registerPost } = await import("@/app/api/auth/register/route");
    const { POST: completePost } = await import("@/app/api/auth/register/complete/route");
    const email = unique();
    await resetRegisterLimits(email);

    await callApi(registerPost, {
      method: "POST",
      body: { email, name: "严格模式", password: "User@123456" },
    });
    const token = await outboxToken(email);

    const first = await callApi(completePost, {
      method: "POST",
      body: { token, password: "User@123456" },
    });
    expect(first.status).toBe(200);

    // 申请行已随建号原子删除
    expect(await prisma.pendingRegistration.findUnique({ where: { email } })).toBeNull();

    // 重放 → 拒绝
    const replay = await callApi(completePost, {
      method: "POST",
      body: { token, password: "User@123456" },
    });
    expect(replay.status).toBe(400);
    expect(await prisma.user.count({ where: { email } })).toBe(1);

    await cleanup(email);
  });

  it("过期令牌（1 小时 TTL）不能完成注册", async () => {
    const { POST: completePost } = await import("@/app/api/auth/register/complete/route");
    const { hashPassword } = await import("@/lib/auth/password");
    const email = unique();
    const token = "expired-token-for-ttl-test-0000000000";

    await prisma.pendingRegistration.create({
      data: {
        email,
        name: "过期测试",
        passwordHash: await hashPassword("User@123456"),
        tokenHash: sha256Hex(token),
        expiresAt: new Date(Date.now() - 1000),
      },
    });

    const res = await callApi(completePost, {
      method: "POST",
      body: { token, password: "User@123456" },
    });
    expect(res.status).toBe(400);
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();

    await cleanup(email);
  });
});

describe("REQUIRE_VERIFIED_EMAIL_FOR_CHECKOUT 下单门控", () => {
  beforeAll(() => {
    vi.stubEnv("REQUIRE_VERIFIED_EMAIL_FOR_CHECKOUT", "true");
    vi.resetModules();
  });

  afterAll(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("开启时 emailVerified=true 且 emailVerifiedAt 非空才可下单（合取，缺一不可）", async () => {
    const { POST: ordersPost } = await import("@/app/api/orders/route");
    const { signAccessToken } = await import("@/lib/auth/jwt");
    const { resetRateLimit } = await import("@/lib/rate-limit");

    const product = await prisma.product.findFirstOrThrow({
      where: { status: "ACTIVE", stock: { gt: 5 } },
    });

    // 三种邮箱状态：未验证 / 存量「true 但无时间戳」/ 真实验证（true + 时间戳）
    const cases: {
      label: string;
      emailVerified: boolean;
      emailVerifiedAt: Date | null;
      want: number;
    }[] = [
      { label: "未验证", emailVerified: false, emailVerifiedAt: null, want: 403 },
      // 关键合取项：布尔位可能来自存量数据（迁移不回填时间戳），没有真实验证时间就不算已证明
      { label: "存量true但无时间戳", emailVerified: true, emailVerifiedAt: null, want: 403 },
      { label: "真实验证", emailVerified: true, emailVerifiedAt: new Date(), want: 200 },
    ];

    for (const c of cases) {
      const email = unique();
      const user = await prisma.user.create({
        data: {
          email,
          name: `门控-${c.label}`,
          passwordHash: "gate-test-not-a-login-hash",
          role: "CUSTOMER",
          emailVerified: c.emailVerified,
          emailVerifiedAt: c.emailVerifiedAt,
        },
      });
      const address = await prisma.address.create({
        data: {
          userId: user.id,
          recipientName: "门控收货人",
          phone: "13800138000",
          province: "广东省",
          city: "深圳市",
          district: "南山区",
          detail: "科技园路 9 号",
        },
      });

      await resetRateLimit(`order-create:${user.id}`);
      const accessToken = await signAccessToken({
        sub: user.id,
        email,
        name: user.name,
        role: "CUSTOMER",
      });
      const res = await callApi(ordersPost, {
        method: "POST",
        cookies: { [ACCESS_TOKEN_COOKIE]: accessToken },
        body: {
          items: [{ productId: product.id, quantity: 1 }],
          addressId: address.id,
          contactEmail: email,
        },
      });
      expect(res.status, c.label).toBe(c.want);

      const body = (await res.clone().json()) as {
        data?: { order?: { orderNumber: string } };
      };
      if (body.data?.order?.orderNumber) {
        await prisma.order.deleteMany({ where: { orderNumber: body.data.order.orderNumber } });
      }
      await prisma.address.deleteMany({ where: { userId: user.id } });
      await prisma.user.deleteMany({ where: { id: user.id } });
    }
  });

  it("存量 true/无时间戳用户可补救：重发 → 点链接补时间戳 → 严格门控下可下单", async () => {
    const { POST: resendPost } = await import("@/app/api/auth/verify-email/resend/route");
    const { POST: verifyPost } = await import("@/app/api/auth/verify-email/route");
    const { POST: ordersPost } = await import("@/app/api/orders/route");
    const { hashPassword } = await import("@/lib/auth/password");
    const { login } = await import("../helpers/api");
    const { resetRateLimit } = await import("@/lib/rate-limit");

    const email = unique();
    // 存量行：emailVerified=true 但 emailVerifiedAt=null（迁移不回填的历史数据）
    const legacy = await prisma.user.create({
      data: {
        email,
        name: "存量已验证",
        passwordHash: await hashPassword("User@123456"),
        role: "CUSTOMER",
        emailVerified: true,
        emailVerifiedAt: null,
      },
    });
    const { jar } = await login(email, "User@123456");
    const cookies = {
      [ACCESS_TOKEN_COOKIE]: jar.get(ACCESS_TOKEN_COOKIE)!,
      [REFRESH_TOKEN_COOKIE]: jar.get(REFRESH_TOKEN_COOKIE)!,
    };

    // 重发验证邮件：不再被「emailVerified=true」一刀切拒绝
    const resend = await callApi(resendPost, { method: "POST", cookies });
    expect(resend.status, "resend 应放行存量 true/无时间戳 行").toBe(200);

    const outbox = await prisma.mailOutbox.findFirst({
      where: { to: email, template: "verify-email" },
      orderBy: { createdAt: "desc" },
    });
    expect(outbox).not.toBeNull();
    const link = (outbox!.data as { link?: string }).link ?? "";
    const token = new URL(link).searchParams.get("token") ?? "";
    expect(token).toBeTruthy();

    // 点击链接：存量行补上真实验证时间戳（布尔位 + 时间戳一起成立）
    const verified = await callApi(verifyPost, { method: "POST", body: { token } });
    expect(verified.status).toBe(200);
    const after = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(after.emailVerified).toBe(true);
    expect(after.emailVerifiedAt).not.toBeNull();

    // 严格下单门控开启：补救完成后可下单（此前会被永久拦死）
    const product = await prisma.product.findFirstOrThrow({
      where: { status: "ACTIVE", stock: { gt: 5 } },
    });
    const address = await prisma.address.create({
      data: {
        userId: legacy.id,
        recipientName: "存量补救收货人",
        phone: "13800138000",
        province: "广东省",
        city: "深圳市",
        district: "南山区",
        detail: "科技园路 10 号",
      },
    });
    await resetRateLimit(`order-create:${legacy.id}`);
    const orderRes = await callApi(ordersPost, {
      method: "POST",
      cookies,
      body: {
        items: [{ productId: product.id, quantity: 1 }],
        addressId: address.id,
        contactEmail: email,
      },
    });
    expect(orderRes.status).toBe(200);
    const body = (await orderRes.clone().json()) as {
      data?: { order?: { orderNumber: string } };
    };
    expect(body.data?.order?.orderNumber).toBeTruthy();

    if (body.data?.order?.orderNumber) {
      await prisma.order.deleteMany({ where: { orderNumber: body.data.order.orderNumber } });
    }
    await prisma.address.deleteMany({ where: { userId: legacy.id } });
    const models = prisma as unknown as Record<
      string,
      { deleteMany(query: unknown): Promise<unknown> } | undefined
    >;
    await models.mailOutbox?.deleteMany({ where: { to: email } });
    await prisma.user.deleteMany({ where: { id: legacy.id } });
  });
});
