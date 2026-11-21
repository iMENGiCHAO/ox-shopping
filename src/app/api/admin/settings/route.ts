import { apiHandler, json, readJson } from "@/lib/api";
import { requireAdmin, requireStaff } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { siteSettingsSchema } from "@/lib/validations/admin";
import { isLogoArtworkDark, isSafeLogoUrl } from "@/lib/logo-contrast";
import { badRequest, rateLimited } from "@/lib/errors";
import { invalidateSettingsCache } from "@/server/services/settings.service";
import { env, isS3Configured } from "@/lib/env";
import { Prisma } from "@prisma/client";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limits";

export const runtime = "nodejs";

/** GET /api/admin/settings — 全部站点设置 + 服务端环境状态（只读，不暴露任何密钥） */
export const GET = apiHandler(async () => {
  const actor = await requireStaff();
  const rows = await prisma.siteSetting.findMany();
  const settings: Record<string, unknown> = {};
  for (const r of rows) {
    // 安全审计：邮件通道配置（smtpHost/用户名/加密后的密钥密文）仅 ADMIN 可见 ——
    // SUPPORT 负责日常订单客服，不需要接触基础设施凭据（此前全量返回）。
    if (r.key === "mail_config" && actor.role !== "ADMIN") continue;
    settings[r.key] = r.value;
  }
  return json({
    settings,
    /** 后端环境状态（只读，供设置页提示；密钥一律不返回） */
    envStatus: {
      mailProvider: env.MAIL_PROVIDER,
      storageDriver: isS3Configured ? "s3" : "local",
      currency: env.CURRENCY,
    },
  });
});

/** PUT /api/admin/settings — 批量更新(upsert) */
export const PUT = apiHandler(async (req) => {
  const actor = await requireAdmin();
  // 后台写操作限流：单管理员 60 次/10 分钟（RATE_LIMITS.adminWrite）
  const rl = await rateLimit({
    key: `admin-write:${actor.id}`,
    ...RATE_LIMITS.adminWrite,
  });
  if (!rl.ok) throw rateLimited("Too many requests, please try again later");

  const input = await readJson(req, siteSettingsSchema);

  // 在任何设置落库前拒绝危险 Logo URL，避免“先保存、后探测”留下 SSRF/跟踪载荷。
  if ("siteLogoUrl" in input && typeof input.siteLogoUrl === "string" && input.siteLogoUrl) {
    const value = input.siteLogoUrl;
    const safeLocal =
      value.startsWith("/api/uploads/") &&
      !value.slice("/api/uploads/".length).includes("..") &&
      !value.includes("?") &&
      !value.includes("#");
    const safeRemote = /^https?:\/\//i.test(value) && (await isSafeLogoUrl(value));
    if (!safeLocal && !safeRemote) throw badRequest("Logo URL 不安全或不受支持");
  }

  for (const [key, value] of Object.entries(input)) {
    const jsonValue = value as Prisma.InputJsonValue;
    await prisma.siteSetting.upsert({
      where: { key },
      update: { value: jsonValue },
      create: { key, value: jsonValue },
    });
  }

  // LOGO 更新时同步测定图案明度：黑色顶栏上深色图案需自动反白。
  // 测定失败（返回 null）时删除标记，视为"不反白"的保守默认。
  if ("siteLogoUrl" in input) {
    const url = typeof input.siteLogoUrl === "string" ? input.siteLogoUrl : null;
    const dark = url ? await isLogoArtworkDark(url) : false;
    if (dark === null) {
      await prisma.siteSetting.deleteMany({ where: { key: "siteLogoDarkArtwork" } });
    } else {
      await prisma.siteSetting.upsert({
        where: { key: "siteLogoDarkArtwork" },
        update: { value: dark },
        create: { key: "siteLogoDarkArtwork", value: dark },
      });
    }
  }

  // 使前端 getSiteSettings() 缓存立即失效，改动近实时直达前台
  await invalidateSettingsCache();

  await audit({
    userId: actor.id,
    action: "SETTINGS_UPDATE",
    entity: "SiteSetting",
    meta: { keys: Object.keys(input) },
    req,
  });
  return json({ settings: input });
});
