import "server-only";
import { randomBytes } from "node:crypto";
import type { User } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sha256 } from "@/lib/utils";
import { verifyPassword } from "@/lib/auth/password";
import { PENDING_REGISTRATION_TTL } from "@/lib/constants";

/**
 * 严格注册（REGISTER_REQUIRE_EMAIL_VERIFICATION=true）的受理与完成。
 *
 * Task 2 绑定决策下的机密分布：
 *   - 口令哈希**只落库**（pending_registrations.passwordHash）；
 *   - 确认链接里只有 32 字节 CSPRNG 不透明令牌（base64url），URL / 日志 / MailOutbox
 *     里都不含口令材料 —— 访问日志泄露不再等于凭据泄露；
 *   - 数据库只存令牌的 SHA-256：拖库拿不到可用链接（需同时知道口令）；
 *   - 完成注册 = 同一事务里的原子「消费申请 + 建号」：条件删除（含过期复核）
 *     count=1 才算拿到，并发双击同一链接只有一个赢家；消费与建号要么都发生、
 *     要么都不发生（回滚恢复申请行）。
 *
 * 生命周期：1 小时过期（PENDING_REGISTRATION_TTL）；新申请覆盖同邮箱旧申请
 * （email 唯一 + upsert），受理路径顺手 deleteMany 过期行兜底清理。
 */

/** 32 字节 CSPRNG → base64url（43 字符，URL 安全，无 「.」 —— 不是 JWT） */
function newOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

export interface CreatePendingRegistrationInput {
  email: string;
  name: string;
  passwordHash: string;
}

/**
 * 受理严格注册：落库待建号申请，返回**只进确认链接**的不透明令牌。
 * 调用方（register 路由）把令牌拼进确认链接并经持久 MailOutbox 发出。
 */
export async function createPendingRegistration(
  input: CreatePendingRegistrationInput,
): Promise<string> {
  // 过期申请兜底清理：不依赖独立清理任务（Task 3 起可并入调度器统一处理）
  await prisma.pendingRegistration.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });

  const token = newOpaqueToken();
  const tokenHash = await sha256(token);
  const expiresAt = new Date(Date.now() + PENDING_REGISTRATION_TTL * 1000);

  // email 唯一：同邮箱重复申请（含「没收到邮件？再发一次」）覆盖旧申请 ——
  // 旧链接随之失效，邮箱侧始终只有一条有效确认路径
  await prisma.pendingRegistration.upsert({
    where: { email: input.email },
    create: {
      email: input.email,
      name: input.name,
      passwordHash: input.passwordHash,
      tokenHash,
      expiresAt,
    },
    update: {
      name: input.name,
      passwordHash: input.passwordHash,
      tokenHash,
      expiresAt,
    },
  });

  return token;
}

export type CompletePendingRegistrationResult =
  | {
      ok: true;
      user: Pick<
        User,
        | "id"
        | "email"
        | "name"
        | "role"
        | "status"
        | "emailVerified"
        | "emailVerifiedAt"
        | "mustChangePassword"
      >;
    }
  | { ok: false; reason: "invalid_token" | "wrong_password" | "email_taken" };

/** 条件删除 count=0 → 申请已被并发请求消费（或刚好过期） */
class PendingRegistrationAlreadyConsumedError extends Error {
  constructor() {
    super("pending registration already consumed");
    this.name = "PendingRegistrationAlreadyConsumedError";
  }
}

/**
 * 完成注册：核对不透明令牌 + 复核口令，原子「消费申请 + 建号」。
 *
 * 口令复核（链接之外再验一次口令）保留 —— 防邮箱抢注：甲拿乙的邮箱注册时，
 * 链接落到乙手里，乙不知道甲设的口令就建不出号，自己的邮箱仍可正常注册。
 */
export async function completePendingRegistration(
  token: string,
  password: string,
): Promise<CompletePendingRegistrationResult> {
  const tokenHash = await sha256(token);
  const pending = await prisma.pendingRegistration.findUnique({ where: { tokenHash } });
  const now = new Date();
  if (!pending || pending.expiresAt <= now) {
    return { ok: false, reason: "invalid_token" };
  }

  if (!(await verifyPassword(password, pending.passwordHash))) {
    return { ok: false, reason: "wrong_password" };
  }

  try {
    const user = await prisma.$transaction(async (tx) => {
      // 原子消费：条件删除（含过期复核）把「拿号」变成单赢竞争；
      // 删除与建号同事务 —— 建号失败（如邮箱被并发占用）则整体回滚、申请保留。
      const consumed = await tx.pendingRegistration.deleteMany({
        where: { id: pending.id, tokenHash, expiresAt: { gt: new Date() } },
      });
      if (consumed.count === 0) throw new PendingRegistrationAlreadyConsumedError();

      // 点开邮件链接本身就是邮箱归属证明：emailVerified + emailVerifiedAt 一起置上
      return tx.user.create({
        data: {
          email: pending.email,
          name: pending.name,
          passwordHash: pending.passwordHash,
          role: "CUSTOMER",
          emailVerified: true,
          emailVerifiedAt: new Date(),
        },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          status: true,
          emailVerified: true,
          emailVerifiedAt: true,
          mustChangePassword: true,
        },
      });
    });
    return { ok: true, user };
  } catch (err) {
    if (err instanceof PendingRegistrationAlreadyConsumedError) {
      return { ok: false, reason: "invalid_token" };
    }
    if ((err as { code?: string })?.code === "P2002") {
      // 邮箱已被占用（如申请期间又在默认模式建了号）：清掉**这一条**死申请，
      // 按「已注册」口径返回 —— 该结论只暴露给持有链接的人，不是枚举通道。
      // 只按 id+tokenHash 精确删除：期间同邮箱若被新申请覆盖（upsert 同行换令牌），
      // 旧 tokenHash 匹配不到即不删 —— 绝不误删更新的申请。
      await prisma.pendingRegistration
        .deleteMany({ where: { id: pending.id, tokenHash } })
        .catch(() => undefined);
      return { ok: false, reason: "email_taken" };
    }
    throw err;
  }
}
