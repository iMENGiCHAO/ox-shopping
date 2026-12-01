import { apiHandler, json, readJson } from "@/lib/api";
import { badRequest, rateLimited } from "@/lib/errors";
import { requireStaff } from "@/lib/auth/session";
import { completePresignedUpload } from "@/lib/storage";
import { audit } from "@/lib/audit";
import { z } from "zod";
import { rateLimit } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limits";

export const runtime = "nodejs";

const completeBodySchema = z.object({
  key: z.string().trim().min(1).max(300),
  mime: z.string().trim().min(1).max(100),
  size: z.number().int().positive(),
});

/**
 * POST /api/admin/uploads/complete — S3 直传完成闸门。
 * PUT 成功不代表内容可信；这里重新读取对象并校验大小、MIME 与图片 magic，
 * 校验失败会删除对象，客户端不得在 complete 成功前使用 publicUrl。
 */
export const POST = apiHandler(async (req) => {
  const actor = await requireStaff();
  // 后台写操作限流：单管理员 60 次/10 分钟（RATE_LIMITS.adminWrite）
  const rl = await rateLimit({
    key: `admin-write:${actor.id}`,
    ...RATE_LIMITS.adminWrite,
  });
  if (!rl.ok) throw rateLimited("Too many requests, please try again later");

  const input = await readJson(req, completeBodySchema);
  const result = await completePresignedUpload(input.key, input.mime, input.size, actor.id);
  if (!result.ok) throw badRequest(result.error ?? "上传验证失败");
  await audit({
    userId: actor.id,
    action: "UPLOAD",
    entity: "Upload",
    entityId: input.key,
    meta: { size: input.size, mime: input.mime, storage: "s3", validated: true },
    req,
  });
  return json({ ok: true, key: input.key, publicUrl: result.url });
});
