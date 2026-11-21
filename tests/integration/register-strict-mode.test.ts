import { describe, expect, it, beforeAll, afterAll, vi } from "vitest";
import { callApi, getData, CookieJar } from "../helpers/api";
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
 * 覆盖：
 *   1. 已注册邮箱 vs 未注册邮箱 → 状态码、响应体、Cookie 三者完全一致；
 *   2. 申请阶段不落库、不下发会话；
 *   3. 完成注册才真正建号（且口令对不上时建不出号 —— 防邮箱抢注）。
 */
const unique = () => `strict-${Date.now()}-${Math.floor(Math.random() * 1e6)}@test.local`;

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
    const { resetRateLimit } = await import("@/lib/rate-limit");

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
      await resetRateLimit(`register-email:${email}`);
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
    expect(freshJar.get(ACCESS_TOKEN_COOKIE)).toBeUndefined();
    expect(existingJar.get(REFRESH_TOKEN_COOKIE)).toBeUndefined();
    expect(freshJar.get(REFRESH_TOKEN_COOKIE)).toBeUndefined();

    // 申请阶段不落库
    expect(await prisma.user.findUnique({ where: { email: freshEmail } })).toBeNull();

    await prisma.user.deleteMany({ where: { email: existingEmail } });
  });

  it("完成注册才真正建号；口令对不上时建不出号（防邮箱抢注）", async () => {
    const { POST: completePost } = await import("@/app/api/auth/register/complete/route");
    const { hashPassword } = await import("@/lib/auth/password");
    const { signRegisterToken } = await import("@/lib/auth/jwt");

    const email = unique();
    const token = await signRegisterToken({
      email,
      name: "严格模式",
      passwordHash: await hashPassword("User@123456"),
    });

    // 口令不对 → 建不出号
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

    await prisma.user.deleteMany({ where: { email } });
  });
});
