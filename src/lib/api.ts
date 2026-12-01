import "server-only";
import { NextRequest, NextResponse } from "next/server";
import type { ZodType, z } from "zod";
import { ApiError, toApiError } from "@/lib/errors";
import { localizeErrorMessage, localizeErrorDetails } from "@/lib/error-i18n";
import { langForApiRequest } from "@/lib/request-lang";
import { logApiFailure, withRequest } from "@/lib/logger";
import { captureException } from "@/lib/monitoring";
import type { ApiErrorBody, ApiResponse } from "@/types/api";

/**
 * 从请求推断错误文案语言。规则见 `lib/request-lang`：
 * **后台（/api/admin/*）恒中文**，店面按币种/shop-lang cookie。
 */
function requestLang(req: NextRequest): "zh" | "en" {
  return langForApiRequest(req);
}

const SENSITIVE_QUERY_KEY = /(token|secret|password|credential|signature|api[-_]?key)/i;

/**
 * 供日志与 Sentry 使用的安全 URL：保留路由和排障所需 query 名称，但把访问令牌、
 * 签名、密钥等值替换为固定标记。禁止记录 fragment（可能承载 OAuth 回调凭据）。
 */
export function sanitizeUrlForObservability(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    for (const key of url.searchParams.keys()) {
      if (SENSITIVE_QUERY_KEY.test(key)) url.searchParams.set(key, "[REDACTED]");
    }
    url.hash = "";
    return url.toString();
  } catch {
    return "[invalid-url]";
  }
}

/** 成功响应：{ data } */
export function json<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json({ data } satisfies ApiResponse<T>, init);
}

/** 分页响应（extra：附加元数据字段，如低库存阈值等与列表联动的口径信息） */
export function jsonPaginated<T>(
  data: T[],
  pagination: { page: number; pageSize: number; total: number; totalPages: number },
  init?: ResponseInit,
  extra?: Record<string, unknown>,
): NextResponse {
  return NextResponse.json({ data, pagination, ...extra }, init);
}

/** 错误响应：{ error: { code, message, details } } */
export function jsonError(error: ApiError, init?: ResponseInit): NextResponse {
  const body: ApiErrorBody = {
    error: { code: error.code, message: error.message, details: error.details },
  };
  return NextResponse.json(body, {
    status: error.status,
    ...(init ?? {}),
  });
}

/** Next.js 16：动态路由 params 为 Promise，包装器统一 await 后传给业务 handler。
 * 类型放宽为 Promise<unknown> 以满足 Next 构建期对路由签名（Promise<{}>）的校验。 */
type RouteContext = {
  params: Record<string, string | string[]> | Promise<unknown>;
};

type Handler = (
  req: NextRequest,
  ctx: { params: Record<string, string | string[]> },
) => Promise<Response>;
/** 导出的路由函数签名：兼容 Next 16 传入的 { params: Promise<{}> } */
type RouteHandler = (req: NextRequest, ctx: RouteContext) => Promise<Response>;

/**
 * Route Handler 统一包装器：
 * - 结构化错误响应(ApiError/ZodError/未知错误)
 * - 请求日志(requestId 贯穿)
 * - 未知错误上报 Sentry(可选)
 */
export function apiHandler(handler: Handler): RouteHandler {
  return async (req, ctx: RouteContext) => {
    const log = withRequest(req);
    const started = Date.now();
    try {
      const res = await handler(req, {
        params: (await ctx.params) as Record<string, string | string[]>,
      });
      log.info(
        {
          method: req.method,
          url: sanitizeUrlForObservability(req.url),
          status: res.status,
          durationMs: Date.now() - started,
        },
        "api ok",
      );
      return res;
    } catch (err) {
      const apiError = toApiError(err);
      // 唯一约束冲突（并发双击/TOCTOU 输家）统一转 409：check-then-create 竞态下
      // 第二次写入撞 P2002，此前落 500 + Sentry 告警——数据没坏但体验与告警全是噪音
      if (
        typeof err === "object" &&
        err !== null &&
        (err as { code?: string }).code === "P2002" &&
        apiError.status >= 500
      ) {
        apiError.status = 409;
        apiError.code = "CONFLICT";
        apiError.message = "Duplicate submission: the record already exists";
      }
      // 按状态分级：4xx 客户端错误不打堆栈（401 未登录属正常噪音，降为 debug）
      logApiFailure(err, req, {
        status: apiError.status,
        code: apiError.code,
        durationMs: Date.now() - started,
      });
      if (apiError.status >= 500) {
        captureException(err, {
          url: sanitizeUrlForObservability(req.url),
          method: req.method,
        });
      }
      // 按请求语言本地化错误文案（服务端日志保留原始英文，仅响应体本地化）
      const lang = requestLang(req);
      const localized = localizeErrorMessage(apiError.message, lang);
      if (localized !== apiError.message) {
        apiError.message = localized;
      }
      // 字段级校验消息同样要本地化 —— 否则中文界面下表单报英文、英文界面下报中文
      apiError.details = localizeErrorDetails(apiError.details, lang);
      return jsonError(apiError);
    }
  };
}

/**
 * 读取并校验 JSON 请求体(自动处理空 body / 解析失败)。
 * 返回类型显式钉在 schema 的 **output** 侧：Zod 4 的 ZodType 泛型带 input/output
 * 两侧，写成 ZodType<T> 时 TS 推断会漂到 input 侧（.default()/.coerce 字段
 * 退化成 optional/unknown），与 safeParse 的实际产出不符。
 */
export async function readJson<S extends ZodType>(req: Request, schema: S): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError(400, "BAD_REQUEST", "Request body is not valid JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => ({
      path: i.path.join("."),
      message: i.message,
    }));
    throw new ApiError(400, "VALIDATION_ERROR", "Invalid request parameters", details);
  }
  return parsed.data;
}

/** 读取查询参数中的可选值(trim 后为空返回 undefined) */
export function searchParam(searchParams: URLSearchParams, name: string): string | undefined {
  const v = searchParams.get(name)?.trim();
  return v ? v : undefined;
}
