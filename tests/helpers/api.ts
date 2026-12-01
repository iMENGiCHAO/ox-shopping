import { NextRequest } from "next/server";
import { getClientIp } from "@/lib/server/utils-server";
import { prisma } from "@/lib/prisma";

/**
 * 集成测试工具：直接调用 Next.js Route Handler（无需启动服务器）。
 * 认证通过 Cookie 传递；CSRF 由中间件负责（直调时不校验，中间件单独测试）。
 */

export interface RequestOptions {
  method?: string;
  body?: unknown;
  cookies?: Record<string, string>;
  headers?: Record<string, string>;
}

export class CookieJar {
  private map = new Map<string, string>();

  /** 从响应 Set-Cookie 吸收 Cookie（自动去重更新） */
  absorb(response: Response): void {
    const setCookies = response.headers.getSetCookie?.() ?? [];
    const raw = response.headers.get("set-cookie");
    const list = setCookies.length > 0 ? setCookies : raw ? [raw] : [];
    for (const item of list) {
      const [pair] = item.split(";");
      const idx = pair!.indexOf("=");
      const name = pair!.slice(0, idx);
      const value = pair!.slice(idx + 1);
      if (value === "") {
        this.map.delete(name);
      } else {
        this.map.set(name, value);
      }
    }
  }

  set(name: string, value: string): void {
    this.map.set(name, value);
  }

  get(name: string): string | undefined {
    return this.map.get(name);
  }

  header(): string {
    return [...this.map.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  }
}

type Handler = (
  req: NextRequest,
  ctx: { params: Record<string, string | string[]> },
) => Promise<Response>;

export async function callApi(
  handler: Handler,
  opts: RequestOptions & { params?: Record<string, string> } = {},
): Promise<Response> {
  // 注入 next/headers cookies() mock（见 setup-env.ts）
  globalThis.__TEST_COOKIES__ = {
    get: (name: string) => {
      const value = opts.cookies?.[name];
      return value ? { name, value } : undefined;
    },
  };

  const url = new URL("http://test.local" + (opts.headers?.["x-test-url"] ?? "/"));
  const headers = new Headers(opts.headers);
  headers.set("x-forwarded-for", "127.0.0.1");
  if (opts.cookies && Object.keys(opts.cookies).length > 0) {
    headers.set(
      "cookie",
      Object.entries(opts.cookies)
        .map(([k, v]) => `${k}=${v}`)
        .join("; "),
    );
  }
  const req = new NextRequest(url, {
    method: opts.method ?? "GET",
    headers,
    body:
      opts.body !== undefined
        ? typeof opts.body === "string"
          ? opts.body
          : JSON.stringify(opts.body)
        : undefined,
  });
  return handler(req, {
    params: Object.fromEntries(Object.entries(opts.params ?? {}).map(([k, v]) => [k, [v]])),
  });
}

/** 解析 { data } 信封 */
export async function getData<T = Record<string, unknown>>(response: Response): Promise<T> {
  const body = (await response.json()) as { data: T; error?: unknown };
  if ("error" in body) throw new Error(`接口错误: ${JSON.stringify(body.error)}`);
  return body.data as T;
}

/** 用邮箱密码登录，返回 CookieJar */
export async function login(email: string, password: string, jar = new CookieJar()) {
  const { POST } = await import("@/app/api/auth/login/route");
  const res = await callApi(POST, {
    method: "POST",
    body: { email, password },
  });
  jar.absorb(res);
  return { response: res, jar };
}

/**
 * 注册并登录，返回 jar 与用户对象。
 *
 * 注册有两种模式（`REGISTER_REQUIRE_EMAIL_VERIFICATION` 切换），这里都兼容：
 *   - 默认「注册即用」：`/api/auth/register` 直接建号 + 下发会话；
 *   - 严格模式：接口只受理申请，账号在 `/api/auth/register/complete` 才落地 ——
 *     这里用服务端同一套签发函数造令牌（测试与服务端同进程，不必真的收邮件）。
 *
 * 返回的 `user` 是**用户对象本身**（`{ id, email, ... }`），不是接口信封。
 *
 * 顺带清零注册相关的限流桶：这些桶按 IP / 邮箱计，而集成测试的所有请求
 * 都来自同一个「假 IP」，且集成测试跑在**同一个进程**（vitest singleFork），
 * 不清会互相挤占（与被测逻辑无关，属测试噪声）。
 */
export async function registerAndLogin(email: string, password = "User@123456") {
  const { POST: registerPost } = await import("@/app/api/auth/register/route");
  const { POST: completePost } = await import("@/app/api/auth/register/complete/route");
  const { resetRateLimit } = await import("@/lib/rate-limit");

  for (const ip of ["127.0.0.1", "unknown", testClientKey()]) {
    await resetRateLimit(`register:${ip}`);
    await resetRateLimit(`register-complete:${ip}`);
  }
  await resetRateLimit("register:__global__");
  await resetRateLimit(`register-email:${email}`);

  const name = "集成测试用户";
  const res = await callApi(registerPost, {
    method: "POST",
    // 集成用例显式接受推广归因，隐私拒绝路径由 consent-distribution 专项覆盖。
    cookies: { store_consent: "all" },
    body: { email, name, password },
  });

  // 默认模式（注册即用）：响应里就带 user，会话 Cookie 也已下发
  const body = (await res.clone().json()) as { data?: { user?: { id: string; email: string } } };
  if (body.data?.user) {
    const jar = new CookieJar();
    jar.absorb(res);
    return { jar, registerResponse: res, user: body.data.user };
  }

  // 严格模式（REGISTER_REQUIRE_EMAIL_VERIFICATION=true）：账号在「完成注册」才落地。
  // 确认链接只带不透明令牌（口令哈希只落 pending_registrations），测试从持久
  // MailOutbox 的确认邮件里取同一个令牌（测试与服务端同进程，不必真的收邮件）。
  const outbox = await prisma.mailOutbox.findFirst({
    where: { to: email, template: "register-confirm" },
    orderBy: { createdAt: "desc" },
  });
  if (!outbox) throw new Error("严格模式注册未排队确认邮件（MailOutbox 缺 register-confirm 行）");
  const link = (outbox.data as { link?: string }).link ?? "";
  const token = new URL(link).searchParams.get("token");
  if (!token) throw new Error("确认链接缺少不透明 token 参数");
  const done = await callApi(completePost, {
    method: "POST",
    cookies: { store_consent: "all" },
    body: { token, password },
  });
  const jar = new CookieJar();
  jar.absorb(done);
  const doneData = (await getData(done)) as { user: { id: string; email: string } };
  return {
    jar,
    registerResponse: res,
    completeResponse: done,
    user: doneData.user,
  };
}

/**
 * 当前测试请求的「客户端标识」——用**运行时同一算法**推导（`getClientIp`）。
 *
 * 为什么不能写死 `"127.0.0.1"` / `"unknown"`：B1 修复后，`TRUST_PROXY=false`（测试默认）
 * 时不再返回常量 `"unknown"`（那会让全体客户端共享一个限流桶），而是退化为请求头指纹
 * （`anon:<hash>`）。测试若要清零某个 IP 维度的限流桶，必须用这里推导出的值，
 * 否则重置的是不存在的键 → 限流照旧生效 → 集成测试 429 失败。
 *
 * 用法：`await resetRateLimit(`register:${testClientKey()}`)`
 */
export function testClientKey(): string {
  const req = new NextRequest(new URL("http://test.local/"), {
    method: "POST",
    headers: new Headers({ "x-forwarded-for": "127.0.0.1" }),
  });
  return getClientIp(req);
}
