import { describe, expect, it, beforeAll } from "vitest";
import {
  callApi,
  getData,
  login,
  registerAndLogin,
  CookieJar,
  testClientKey,
} from "../helpers/api";
import { prisma } from "@/lib/prisma";
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "@/lib/constants";

/** 认证与用户 API 集成测试（直接调用 Route Handler） */

const unique = () => `it-${Date.now()}-${Math.floor(Math.random() * 1e6)}@test.local`;

async function cleanup(email: string) {
  await prisma.user.deleteMany({ where: { email } });
}

describe("认证流程", () => {
  it("注册 → 登录 → me → 刷新 → 登出", async () => {
    const email = unique();

    // 注册（默认模式「注册即用」：建号 + 自动登录 —— 顾客提交后直接能逛能买）
    const { POST: registerPost } = await import("@/app/api/auth/register/route");
    const reg = await callApi(registerPost, {
      method: "POST",
      body: { email, name: "集成测试", password: "User@123456" },
    });
    expect(reg.status).toBe(200);
    const regUser = (await getData(reg)) as { user: { email: string; role: string } };
    expect(regUser.user.email).toBe(email);
    expect(regUser.user.role).toBe("CUSTOMER");

    const jar = new CookieJar();
    jar.absorb(reg);
    expect(jar.get(ACCESS_TOKEN_COOKIE)).toBeTruthy();
    expect(jar.get(REFRESH_TOKEN_COOKIE)).toBeTruthy();

    // 弱密码注册被拒
    const weak = await callApi(registerPost, {
      method: "POST",
      body: { email: unique(), name: "弱密码", password: "abc" },
    });
    expect(weak.status).toBe(400);

    // 重复注册被拒：409 + 引导登录文案（不再硬邦邦一句「该邮箱已注册」）
    const dup = await callApi(registerPost, {
      method: "POST",
      body: { email, name: "重复", password: "User@123456" },
    });
    expect(dup.status).toBe(409);
    const dupBody = (await dup.json()) as { error?: { message?: string } };
    expect(dupBody.error?.message).toMatch(/already registered/i);

    // me
    const { GET: meGet } = await import("@/app/api/auth/me/route");
    const me = await callApi(meGet, { cookies: cookieRecord(jar) });
    expect(me.status).toBe(200);

    // 错误密码登录
    const wrong = await login(email, "Wrong@123456");
    expect(wrong.response.status).toBe(401);

    // 正确密码登录
    const ok = await login(email, "User@123456");
    expect(ok.response.status).toBe(200);

    // 刷新
    const { POST: refreshPost } = await import("@/app/api/auth/refresh/route");
    const refresh = await callApi(refreshPost, {
      method: "POST",
      cookies: cookieRecord(ok.jar),
    });
    expect(refresh.status).toBe(200);
    ok.jar.absorb(refresh);

    // 登出
    const { POST: logoutPost } = await import("@/app/api/auth/logout/route");
    const logout = await callApi(logoutPost, { method: "POST", cookies: cookieRecord(ok.jar) });
    expect(logout.status).toBe(200);
    ok.jar.absorb(logout);
    expect(ok.jar.get(ACCESS_TOKEN_COOKIE)).toBeUndefined();

    // 登出后 me 401
    const meAfter = await callApi(meGet, { cookies: cookieRecord(ok.jar) });
    expect(meAfter.status).toBe(401);

    await cleanup(email);
  });

  it("种子用户登录并访问资料", async () => {
    const { jar } = await login("user@example.com", "User@123456");
    const { GET: meGet } = await import("@/app/api/auth/me/route");
    const me = await callApi(meGet, { cookies: cookieRecord(jar) });
    expect(me.status).toBe(200);
    const data = (await getData(me)) as { user: { email: string } };
    expect(data.user.email).toBe("user@example.com");
  });
});

describe("注册枚举风险与缓解（安全审计 P0-3 · 默认模式）", () => {
  /**
   * 默认模式「注册即用」= 顾客零摩擦（这是电商主流形态），
   * 代价是「该邮箱已注册」成为一个枚举信号。
   * 这个用例把**缓解措施钉死**，防止以后有人改路由时顺手把它们删掉：
   *   1. 不重复建号（库里始终只有一个账号）；
   *   2. 按邮箱限流 3 次/小时 → 批量探测被限速（第 4 次 429）；
   *   3. 撞库留审计（AUTH_REGISTER_CONFLICT）→ 异常模式事后可查。
   * 真要零枚举请开 REGISTER_REQUIRE_EMAIL_VERIFICATION=true（见 register-strict-mode.test.ts）。
   */
  it("已注册邮箱 → 409 引导登录；不重复建号；同邮箱第 4 次尝试被限流拦下", async () => {
    const email = unique();
    const { POST: registerPost } = await import("@/app/api/auth/register/route");
    const { resetRateLimit } = await import("@/lib/rate-limit");

    const attempt = async () => {
      // 每次都清掉 IP 桶，让断言只反映「按邮箱」那条限流
      for (const ip of ["unknown", "127.0.0.1", testClientKey()]) {
        await resetRateLimit(`register:${ip}`);
      }
      return callApi(registerPost, {
        method: "POST",
        body: { email, name: "枚举测试", password: "User@123456" },
      });
    };

    // 第 1 次：注册成功（默认模式：即用）
    const first = await attempt();
    expect(first.status).toBe(200);
    expect(await prisma.user.count({ where: { email } })).toBe(1);

    // 第 2、3 次：409（引导登录），且**不重复建号**
    for (let i = 0; i < 2; i++) {
      const dup = await attempt();
      expect(dup.status).toBe(409);
    }
    expect(await prisma.user.count({ where: { email } })).toBe(1);

    // 第 4 次：按邮箱的桶（3 次/小时）拦下 → 枚举探测被限速
    const blocked = await attempt();
    expect(blocked.status).toBe(429);

    // 撞库留痕：审计日志里有 AUTH_REGISTER_CONFLICT
    const conflicts = await prisma.auditLog.count({
      where: { action: "AUTH_REGISTER_CONFLICT", meta: { path: ["email"], equals: email } },
    });
    expect(conflicts).toBeGreaterThanOrEqual(1);

    await cleanup(email);
  });
});

describe("默认注册的真实邮箱状态（Task 2）", () => {
  /**
   * Task 2 绑定决策：默认注册保持「注册即用 + 即时会话」，但新用户的邮箱状态必须是
   * **真实的** emailVerified=false / emailVerifiedAt=null —— 不再把「注册时填的邮箱」
   * 伪装成已验证。真实验证（点邮件里的 /auth/verify-email 链接）才把两者一起置上。
   */
  async function resetRegisterLimits(email: string) {
    const { resetRateLimit } = await import("@/lib/rate-limit");
    for (const ip of ["unknown", "127.0.0.1", testClientKey()]) {
      await resetRateLimit(`register:${ip}`);
    }
    await resetRateLimit("register:__global__");
    await resetRateLimit(`register-email:${email}`);
  }

  it("注册即建号 + 下发会话，但 emailVerified=false、emailVerifiedAt=null", async () => {
    const email = unique();
    const { POST: registerPost } = await import("@/app/api/auth/register/route");
    await resetRegisterLimits(email);

    const reg = await callApi(registerPost, {
      method: "POST",
      body: { email, name: "邮箱状态", password: "User@123456" },
    });
    expect(reg.status).toBe(200);

    // 即时会话保留：默认模式零摩擦（漏斗最上游不加验证步骤）
    const jar = new CookieJar();
    jar.absorb(reg);
    expect(jar.get(ACCESS_TOKEN_COOKIE)).toBeTruthy();
    expect(jar.get(REFRESH_TOKEN_COOKIE)).toBeTruthy();

    // 真实邮箱状态：不再伪造「已验证」
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.emailVerified).toBe(false);
    expect(user.emailVerifiedAt).toBeNull();

    await cleanup(email);
  });

  it("默认模式下未验证邮箱仍可下单（checkout 门控默认关闭）", async () => {
    const email = unique();
    const { POST: registerPost } = await import("@/app/api/auth/register/route");
    await resetRegisterLimits(email);

    const reg = await callApi(registerPost, {
      method: "POST",
      body: { email, name: "可下单", password: "User@123456" },
    });
    expect(reg.status).toBe(200);
    const jar = new CookieJar();
    jar.absorb(reg);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.emailVerified).toBe(false);

    const { resetRateLimit } = await import("@/lib/rate-limit");
    await resetRateLimit(`order-create:${user.id}`);

    const product = await prisma.product.findFirstOrThrow({
      where: { status: "ACTIVE", stock: { gt: 5 } },
    });
    const address = await prisma.address.create({
      data: {
        userId: user.id,
        recipientName: "默认模式收货人",
        phone: "13800138000",
        province: "广东省",
        city: "深圳市",
        district: "南山区",
        detail: "科技园路 2 号",
      },
    });

    const { POST: ordersPost } = await import("@/app/api/orders/route");
    const res = await callApi(ordersPost, {
      method: "POST",
      cookies: cookieRecord(jar),
      body: {
        items: [{ productId: product.id, quantity: 1 }],
        addressId: address.id,
        contactEmail: email,
      },
    });
    // REQUIRE_VERIFIED_EMAIL_FOR_CHECKOUT 默认 false：emailVerified=false 不拦下单
    expect(res.status).toBe(200);
    const data = (await getData(res)) as { order: { orderNumber: string } };
    expect(data.order.orderNumber).toBeTruthy();

    await prisma.order.deleteMany({ where: { orderNumber: data.order.orderNumber } });
    await prisma.address.deleteMany({ where: { userId: user.id } });
    await cleanup(email);
  });

  it("点验证邮件链接 → emailVerified=true 且 emailVerifiedAt 非空（两者一起置上）", async () => {
    const email = unique();
    const { POST: registerPost } = await import("@/app/api/auth/register/route");
    await resetRegisterLimits(email);

    const reg = await callApi(registerPost, {
      method: "POST",
      body: { email, name: "待验证", password: "User@123456" },
    });
    expect(reg.status).toBe(200);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.emailVerified).toBe(false);
    expect(user.emailVerifiedAt).toBeNull();

    // 注册后进持久队列的验证邮件里带的就是这个令牌（同签发函数，不必真收邮件）
    const { signEmailToken } = await import("@/lib/auth/jwt");
    const emailToken = await signEmailToken(
      { sub: user.id, email: user.email, purpose: "verify-email" },
      "verify-email",
    );
    const { POST: verifyPost } = await import("@/app/api/auth/verify-email/route");
    const verified = await callApi(verifyPost, {
      method: "POST",
      body: { token: emailToken },
    });
    expect(verified.status).toBe(200);

    const after = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(after.emailVerified).toBe(true);
    expect(after.emailVerifiedAt).not.toBeNull();

    // 重复点击（已验证）：时间戳不被刷新 —— 只在真实验证动作时置一次
    const firstAt = after.emailVerifiedAt;
    await callApi(verifyPost, { method: "POST", body: { token: emailToken } });
    const again = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(again.emailVerifiedAt?.getTime()).toBe(firstAt?.getTime());

    await cleanup(email);
  });
});

describe("密码重置", () => {
  it("忘记密码始终返回成功（防枚举）", async () => {
    const { POST } = await import("@/app/api/auth/forgot-password/route");
    const res = await callApi(POST, {
      method: "POST",
      body: { email: "not-exist@test.local" },
    });
    expect(res.status).toBe(200);
    const data = (await getData(res)) as { ok: boolean };
    expect(data.ok).toBe(true);
  });
});

describe("地址管理", () => {
  let jar: CookieJar;
  const email = unique();

  beforeAll(async () => {
    const r = await registerAndLogin(email);
    jar = r.jar;
  });

  it("新增/列表/更新/删除", async () => {
    const { GET, POST } = await import("@/app/api/user/addresses/route");
    const { PUT, DELETE } = await import("@/app/api/user/addresses/[id]/route");

    const create = await callApi(POST, {
      method: "POST",
      cookies: cookieRecord(jar),
      body: {
        recipientName: "测试收货人",
        phone: "13800138000",
        province: "广东省",
        city: "深圳市",
        district: "南山区",
        detail: "科技园路 1 号 101 室",
        isDefault: true,
      },
    });
    expect(create.status).toBe(200);
    const addr = (await getData(create)) as { address: { id: string; isDefault: boolean } };
    expect(addr.address.isDefault).toBe(true);

    const list = await callApi(GET, { cookies: cookieRecord(jar) });
    expect(list.status).toBe(200);
    const addrs = (await getData(list)) as { addresses: { id: string }[] };
    expect(addrs.addresses.length).toBeGreaterThanOrEqual(1);

    const update = await callApi(PUT, {
      method: "PUT",
      cookies: cookieRecord(jar),
      params: { id: addr.address.id },
      body: { detail: "科技园路 2 号 202 室" },
    });
    expect(update.status).toBe(200);

    const del = await callApi(DELETE, {
      method: "DELETE",
      cookies: cookieRecord(jar),
      params: { id: addr.address.id },
    });
    expect(del.status).toBe(200);
  });
});

function cookieRecord(jar: CookieJar): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const name of [ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE]) {
    const v = jar.get(name);
    if (v) cookies[name] = v;
  }
  return cookies;
}
