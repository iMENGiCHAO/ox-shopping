import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import { env } from "@/lib/env";
import { EMAIL_TOKEN_TTL, REGISTER_TOKEN_TTL } from "@/lib/constants";
import { randomToken } from "@/lib/utils";

/**
 * JWT 签发/校验(jose，HS256)。
 * 注意：本模块被 Edge 中间件引用，不能 import "server-only"。
 * - access token：用户会话(15 分钟)
 * - refresh token：轮换续期(7 天)
 * - email token：邮箱验证(含用途声明，防跨用途复用)
 */

const encoder = new TextEncoder();

export interface AccessTokenPayload extends JWTPayload {
  sub: string;
  email: string;
  name: string;
  role: "ADMIN" | "CUSTOMER" | "SUPPORT";
}

export interface RefreshTokenPayload extends JWTPayload {
  sub: string;
  type: "refresh";
}

/**
 * 邮箱令牌用途。当前唯一用途是邮箱验证（注册 / 重发验证 / 换邮箱）。
 * 令牌自带用途声明并在校验时核对，防止跨用途复用；历史上的
 * "reset-password" 用途已随 token 自助重置死链路一并移除
 * （找回密码走 B-2 人工审批 + 临时密码流，见 password-reset.service）。
 */
export type EmailTokenPurpose = "verify-email";

export interface EmailTokenPayload extends JWTPayload {
  sub: string;
  email: string;
  purpose: EmailTokenPurpose;
}

export async function signAccessToken(payload: AccessTokenPayload): Promise<string> {
  // 安全审计 D1（高危）：此前 access token 与邮箱验证 token 共用 JWT_ACCESS_SECRET
  // 且 access 侧不校验用途 —— 任何拿到验证邮件链接的人可把该 token 当 access token
  // 使用，获得 24 小时（而非 15 分钟）完整顾客会话，且 logout/吊销全部会话都杀不掉
  // （它不在 refreshToken 表里）。现在 access token 携带 purpose 并在校验侧强制比对。
  return new SignJWT({ ...payload, purpose: "access" })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL}s`)
    .sign(encoder.encode(env.JWT_ACCESS_SECRET));
}

export async function verifyAccessToken(token: string): Promise<AccessTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, encoder.encode(env.JWT_ACCESS_SECRET));
    // 用途必须匹配：邮箱/刷新等其他用途的 token 即使密钥相同也绝不当会话用
    if (payload.purpose !== "access") return null;
    return payload as unknown as AccessTokenPayload;
  } catch {
    return null;
  }
}

export async function signRefreshToken(userId: string): Promise<string> {
  return (
    new SignJWT({ type: "refresh" })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(userId)
      // 随机 jti：同一秒内多次签发时保证 token 唯一(tokenHash 有唯一约束)
      .setJti(randomToken(8))
      .setIssuedAt()
      .setExpirationTime(`${env.REFRESH_TOKEN_TTL}s`)
      .sign(encoder.encode(env.JWT_REFRESH_SECRET))
  );
}

export async function verifyRefreshToken(token: string): Promise<RefreshTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, encoder.encode(env.JWT_REFRESH_SECRET));
    if (payload.type !== "refresh") return null;
    return payload as unknown as RefreshTokenPayload;
  } catch {
    return null;
  }
}

export async function signEmailToken(
  payload: Omit<EmailTokenPayload, "iat" | "exp">,
  purpose: EmailTokenPurpose,
): Promise<string> {
  // 签发侧对称断言（verifyEmailToken 的镜像）：purpose 声明必须与载荷内的
  // purpose 一致 —— 该类 token 在 verify 侧必然被拒，不如签发时就 fail-fast。
  if (payload.purpose !== purpose) {
    throw new Error("signEmailToken: purpose declaration mismatch");
  }
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt()
    .setExpirationTime(`${EMAIL_TOKEN_TTL}s`)
    .sign(encoder.encode(env.JWT_ACCESS_SECRET));
}

export async function verifyEmailToken(
  token: string,
  purpose: EmailTokenPurpose,
): Promise<EmailTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, encoder.encode(env.JWT_ACCESS_SECRET));
    const p = payload as unknown as EmailTokenPayload;
    if (p.purpose !== purpose) return null;
    return p;
  } catch {
    return null;
  }
}

/**
 * 注册确认令牌（与「邮箱验证」令牌是**两回事**，不能互相复用）。
 *
 * 载荷里装的是**待创建账号的凭据快照**（邮箱 + 姓名 + 口令哈希），
 * 而不是某个已存在用户的身份证明 —— 账号在点开链接并核对口令之后才真正落地。
 *
 * 为什么把口令哈希放进令牌：
 *   - 不落库（无需新增 pending_registration 表、无需迁移、无需清理任务）；
 *   - 令牌只在**邮箱所有者**手里，且完成环节还要再比一次口令，
 *     所以「拿到令牌」本身不足以建号（见 registerCompleteSchema 注释）。
 */
export interface RegisterTokenPayload extends JWTPayload {
  email: string;
  name: string;
  /** 待创建账号的口令哈希（bcrypt） */
  passwordHash: string;
  purpose: "register";
}

/** 签发注册确认令牌（用途固定为 register，调用方无法声明别的用途） */
export async function signRegisterToken(payload: {
  email: string;
  name: string;
  passwordHash: string;
}): Promise<string> {
  return new SignJWT({ ...payload, purpose: "register" })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt()
    .setExpirationTime(`${REGISTER_TOKEN_TTL}s`)
    .sign(encoder.encode(env.JWT_ACCESS_SECRET));
}

/** 校验注册确认令牌：用途必须是 register，且必需字段齐全 */
export async function verifyRegisterToken(token: string): Promise<RegisterTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, encoder.encode(env.JWT_ACCESS_SECRET));
    const p = payload as unknown as RegisterTokenPayload;
    if (p.purpose !== "register") return null;
    if (!p.email || !p.name || !p.passwordHash) return null;
    return p;
  } catch {
    return null;
  }
}
