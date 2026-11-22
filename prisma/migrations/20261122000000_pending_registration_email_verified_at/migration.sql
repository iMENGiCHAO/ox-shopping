-- 用户：真实邮箱验证时间戳。
-- Task 2 绑定决策：只对「真实验证动作」写时间（点验证邮件链接 / 严格注册确认完成）；
-- 存量 emailVerified=true 的行**不回填**（保持 NULL，绝不伪造验证时间），
-- 严格下单门控（REQUIRE_VERIFIED_EMAIL_FOR_CHECKOUT=true）把 NULL 视为未验证。
ALTER TABLE "users" ADD COLUMN "emailVerifiedAt" TIMESTAMP(3);

-- 严格注册的待建号申请：口令哈希只落库；确认链接只带一次性不透明令牌，
-- 库里仅存其 SHA-256；完成注册 = 与建号同事务的原子「消费 + 建号」；1 小时过期。
CREATE TABLE "pending_registrations" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pending_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pending_registrations_email_key" ON "pending_registrations"("email");
CREATE UNIQUE INDEX "pending_registrations_tokenHash_key" ON "pending_registrations"("tokenHash");
CREATE INDEX "pending_registrations_expiresAt_idx" ON "pending_registrations"("expiresAt");
