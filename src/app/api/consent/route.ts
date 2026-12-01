import { z } from "zod";
import { apiHandler, json, readJson } from "@/lib/api";
import { env } from "@/lib/env";
import { DIST_REF_COOKIE, STORE_CONSENT_COOKIE } from "@/lib/distribution/contract";

export const runtime = "nodejs";

const schema = z.object({ value: z.enum(["all", "necessary"]) });

/** POST /api/consent — 用服务端可读 Cookie 保存隐私选择；necessary 同时撤销推广归因。 */
export const POST = apiHandler(async (req) => {
  const input = await readJson(req, schema);
  const res = json({ ok: true, value: input.value });
  const options = {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    domain: env.COOKIE_DOMAIN || undefined,
  };
  res.cookies.set(STORE_CONSENT_COOKIE, input.value, { ...options, maxAge: 180 * 86_400 });
  if (input.value === "necessary") {
    // 立即撤销已有跟踪 Cookie；后续 proxy/bridge 也必须拒绝历史值。
    res.cookies.set(DIST_REF_COOKIE, "", { ...options, maxAge: 0 });
  }
  return res;
});
