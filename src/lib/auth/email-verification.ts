import type { SessionUser } from "@/types/api";

/**
 * 「真实邮箱证明」判定 —— REQUIRE_VERIFIED_EMAIL_FOR_CHECKOUT=true 时下单的准入条件。
 *
 * 必须同时满足 emailVerified=true **且** emailVerifiedAt 非空（Task 2 绑定决策）：
 * 布尔位可能来自存量数据（迁移不回填时间戳、不伪造验证时间），没有真实验证时间
 * 就不能视为「邮箱归属已证明」—— 订单确认信 / 发货通知 / 退款通知都要寄到
 * 真实归属邮箱，这是唯一的硬证据。
 */
export function emailProofSatisfied(
  user: Pick<SessionUser, "emailVerified" | "emailVerifiedAt">,
): boolean {
  return user.emailVerified && user.emailVerifiedAt !== null;
}
