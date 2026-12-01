# Commercial Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 完成 2026-11-21 审查报告的全部代码与配置整改，同时保留注册即用、后台 Stripe 和开发环境分销默认开启的兼容行为。

**Architecture:** 在现有 Next.js App Router + service + Prisma 架构内增量修复，不重写商城。先用基线提交保存现有工作，再按依赖、认证、生产配置、上传、资金、同意、运营和 UI 稳定性顺序小步交付，每项独立测试与审查。

**Tech Stack:** Next.js 16.4.6、React 19、TypeScript、Zod 4.6.7、Prisma 5/PostgreSQL、Redis、Stripe、S3、Vitest、Playwright、Docker Compose。

**Spec:** docs/specs/2026-11-22-commercial-remediation-design.md

## Global Constraints

- 当前 chore/commercial-hardening 分支直接实施；现有全部改动先作为基线提交，不回退用户工作，不 push。
- 默认注册仍自动登录；新账号 emailVerified=false，真实验证才写 emailVerifiedAt。REQUIRE_VERIFIED_EMAIL_FOR_CHECKOUT 默认 false。
- PAYMENT_MODE=auto 支持 DB Stripe；生产 mock 免费支付仍默认禁止。
- 代码/开发环境分销默认开启；生产 Compose 在合规签署前默认 DISTRIBUTION_ENABLED=false。
- 每个行为修复先 RED 后 GREEN；测试只使用 localhost/ecommerce_test，不碰业务库或真实资金。
- 不盲目 audit fix --force；critical/high 漏洞必须清零。
- 外部真实凭据、异地恢复与法务事项必须标为外部验收，不伪造通过。

## Review Focus

- 并发 complete/register/approve：同一资源只能被认领一次，其他请求不得产生副作用（Tasks 2/4/5/6/8）。
- 历史数据：老 emailVerified 不得伪造 emailVerifiedAt；历史 COD 不得伪造线下确认人（Tasks 2/6）。
- 配置缺失：DB/env Stripe 均不可用时不能免费下单，邮件不可用时严格注册不能假成功（Tasks 2/3）。
- 已有跟踪 Cookie：necessary 后即使 dist_ref 仍存在也不得被消费（Task 7）。
- 多行订单与多商品：筛选/导出不得混入普通订单或重复累计订单金额（Task 8）。

## File Structure

- prisma/schema.prisma + prisma/migrations/20261122000000_commercial_remediation/：PendingRegistration、User.emailVerifiedAt。
- prisma/migrations/20261122010000_upload_tickets/：UploadTicket 及状态索引。
- prisma/migrations/20261122020000_cod_offline_refund/：Refund 线下确认字段与关系。
- src/lib/auth/、src/app/api/auth/、src/components/shop/：注册、邮箱验证、同源跳转。
- src/lib/env.ts、src/lib/mail/index.ts、src/lib/payment/、scripts/preflight-check.ts、docker-compose.yml：生产运行时契约。
- src/lib/storage/、src/app/api/admin/uploads/：上传 ticket 与对象所有权。
- src/server/services/order.service.ts、src/app/api/admin/refunds/、src/app/admin/refunds/：迟到支付与 COD 确认。
- src/app/api/consent/、src/proxy.ts、src/components/shop/cookie-consent.tsx、分销 bridge：同意状态。
- tests/unit、tests/integration、tests/e2e：各任务回归。

---

### Task 1: 保存基线并升级依赖

**Files:**
- Modify: package.json、package-lock.json、受 Zod 4 影响的 src/tests 文件。
- Test: 全体现有测试。

**Interfaces:** Produces 已修复且兼容的 Next 16.4.6 / Zod 4.6.7 工具链，后续任务不得降级。

- [ ] **Step 1:** 将当前全部既有工作提交为 `chore: preserve commercial hardening baseline`，确认 status 仅包含计划/设计文档。
- [ ] **Step 2:** 先记录当前 audit、typecheck、unit 为基线；加入依赖版本/audit 门禁并确认旧版本命中 critical/high。
- [ ] **Step 3:** 升级 Next/eslint-config-next 16.4.6、Zod 4.6.7、兼容的 RHF resolvers 及其余安全依赖；阅读升级后 Next 文档并做最小 API 兼容修改。
- [ ] **Step 4:** 跑 `npm run verify`、`npm run test:integration`、`npm run build`、生产与全量 audit；critical/high=0。
- [ ] **Step 5:** 提交 `fix(deps): clear production security advisories`。

### Task 2: 真实邮箱状态与一次性严格注册

**Files:**
- Modify: prisma/schema.prisma、src/lib/auth/jwt.ts、src/lib/constants.ts、src/lib/validations/auth.ts、src/app/api/auth/register/route.ts、src/app/api/auth/verify-email/route.ts、src/app/api/orders/route.ts、注册 UI、.env.example、docker-compose.yml。
- Create: PendingRegistration migration、src/server/services/registration.service.ts、src/app/api/auth/register/complete 相关实现、tests/integration/register-strict-mode.test.ts 补充。
- Modify: tests/integration/auth.test.ts、tests/unit/commercial-hardening.test.ts。

**Interfaces:** Produces `emailVerifiedAt: Date | null`、`REQUIRE_VERIFIED_EMAIL_FOR_CHECKOUT` 和 opaque token 严格注册；Task 3 使用持久 MailOutbox。

- [ ] **Step 1:** 写失败测试：默认注册 emailVerified=false/emailVerifiedAt=null 且默认仍可下单；严格注册 URL 不含 passwordHash；token 只能消费一次；严格下单要求真实 emailVerifiedAt。
- [ ] **Step 2:** 分别运行 auth/register/order 测试，确认旧实现按上述断言失败。
- [ ] **Step 3:** 实现 PendingRegistration（tokenHash 唯一、email 唯一、1h TTL）、原子 complete、真实验证时间、独立 checkout 开关；默认注册排队验证邮件。
- [ ] **Step 4:** 跑相关 unit/integration 和空库 migration，确认通过。
- [ ] **Step 5:** 提交 `fix(auth): separate email proof from instant registration`。

### Task 3: 邮件、Stripe、Metrics 生产运行时契约

**Files:**
- Modify: src/lib/env.ts、src/lib/mail/index.ts、src/lib/payment/channel.service.ts、src/server/services/order.service.ts 的 mock 回落、scripts/preflight-check.ts、readiness/launch-readiness、docker-compose.yml、compose.local、.env.example。
- Test: tests/unit/payment-channels.test.ts、tests/unit/commercial-hardening.test.ts、tests/integration/mail-config.test.ts、tests/integration/payment-notify.test.ts。

**Interfaces:** Produces 统一的真实邮件/Stripe readiness；Task 5 的 Stripe worker 可继续读取 DB 渠道。

- [ ] **Step 1:** 写失败配置测试：生产 console/缺凭据邮件被拒绝；auto + 仅 DB Stripe 可通过 preflight；无真实渠道不就绪且不能 mock 下单；METRICS_TOKEN 在 Compose 可见。
- [ ] **Step 2:** 运行测试确认当前冲突和漏传按预期失败。
- [ ] **Step 3:** 实现 env 邮件 fail-fast、env/DB Stripe 双路径 readiness、所有 mock 回落门禁、Compose 变量与文档注释。
- [ ] **Step 4:** 跑邮件/支付测试、preflight 与 compose config 静态断言。
- [ ] **Step 5:** 提交 `fix(prod): unify mail stripe and metrics readiness`。

### Task 4: 上传 ticket 与对象所有权

**Files:**
- Create: UploadTicket migration、tests/integration/upload-security.test.ts。
- Modify: prisma/schema.prisma、src/lib/storage/index.ts、src/app/api/admin/uploads/presign/route.ts、complete/route.ts、调度清理任务。

**Interfaces:** Produces `UploadTicket(key, ownerId, status, expiresAt)`；complete 只能由 owner 原子认领。

- [ ] **Step 1:** 写失败测试：他人 key/重放/过期 complete 拒绝且不 DeleteObject；错误 size 只能清理本人 pending 对象；网络错误不得删除。
- [ ] **Step 2:** 运行上传测试确认当前 catch 删除行为导致失败。
- [ ] **Step 3:** 实现持久 ticket、原子认领、确定性校验失败清理与过期清理。
- [ ] **Step 4:** 跑上传测试、integration 和 migration。
- [ ] **Step 5:** 提交 `fix(upload): bind completion to owned pending tickets`。

### Task 5: 迟到支付交易凭据闭环

**Files:**
- Modify: src/server/services/order.service.ts、tests/integration/financial-integrity.test.ts、tests/integration/payment-notify.test.ts。

**Interfaces:** Consumes Task 3 的 DB Stripe；Produces 取消订单真实 transactionId 的持久化退款路径。

- [ ] **Step 1:** 写失败测试：CANCELLED + paymentSessionId=null + paymentId=null 的迟到支付登记后，worker 使用本次 PaymentIntent 而不是空值。
- [ ] **Step 2:** 运行测试确认旧 worker 缺凭据失败。
- [ ] **Step 3:** 在 Refund + Outbox 同事务中条件补记 paymentId，不覆盖不同已有交易号。
- [ ] **Step 4:** 跑资金与支付通知全套集成测试。
- [ ] **Step 5:** 提交 `fix(payments): persist late payment intent for refunds`。

### Task 6: COD 线下退款确认

**Files:**
- Create: COD offline migration、src/app/api/admin/refunds/[id]/confirm-offline/route.ts、tests/integration/cod-offline-refund.test.ts。
- Modify: prisma/schema.prisma、src/server/services/order.service.ts、src/app/admin/refunds/page.tsx、src/server/serializers.ts。

**Interfaces:** Produces `offlineConfirmedAt/ById/Note` 与 confirm-offline API；只有确认后 outbox 才能完成。

- [ ] **Step 1:** 写失败测试：未确认 COD worker 不得 REFUNDED/冲正；管理员确认后恰好完成一次；重复确认和越权失败。
- [ ] **Step 2:** 运行测试确认当前 COD 直接成功导致失败。
- [ ] **Step 3:** 实现字段、确认 API、worker 门禁和后台确认 UI；历史数据确认字段保持 null。
- [ ] **Step 4:** 跑 COD、退款、分销与 migration 测试。
- [ ] **Step 5:** 提交 `fix(refunds): require offline confirmation for COD`。

### Task 7: Cookie 同意约束分销归因

**Files:**
- Create: src/app/api/consent/route.ts、tests/integration/consent-distribution.test.ts。
- Modify: src/components/shop/cookie-consent.tsx、src/proxy.ts、注册/下单分销 bridge、src/lib/distribution/contract.ts、docker-compose.yml、compose.local.yml。

**Interfaces:** Produces `store_consent=all|necessary`；proxy 和归因消费都读取同一同意状态。

- [ ] **Step 1:** 写失败测试：无同意不写/不消费 dist_ref；necessary 清除并阻止历史 Cookie；all 才允许归因；生产 Compose 默认分销 false。
- [ ] **Step 2:** 运行测试确认当前 localStorage-only 行为失败。
- [ ] **Step 3:** 实现同源 consent API、服务端 Cookie、proxy 与消费双侧门禁、生产/本地 Compose 默认。
- [ ] **Step 4:** 跑 consent、proxy、注册、分销测试。
- [ ] **Step 5:** 提交 `fix(privacy): gate referral attribution on consent`。

### Task 8: 同源跳转、密码审批 CAS、导出一致性

**Files:**
- Modify: src/app/(shop)/auth/login/page.tsx、src/lib/server/ 或 src/lib/ 的同源 helper、src/server/services/password-reset.service.ts、订单列表/导出 where 构造。
- Test: tests/unit/auth-redirect.test.ts、tests/integration/password-reset.test.ts、tests/integration/order-export.test.ts。

**Interfaces:** Produces `safeInternalNext(raw, siteUrl)` 和共享订单筛选函数。

- [ ] **Step 1:** 写失败测试：反斜杠/控制字符/跨域 next 全部回落 /；两个审批只有一个成功；presale 导出不含普通单。
- [ ] **Step 2:** 运行测试确认当前漏洞和竞态失败。
- [ ] **Step 3:** 实现同源解析、事务内 CAS 认领、共享 where。
- [ ] **Step 4:** 跑相关 unit/integration。
- [ ] **Step 5:** 提交 `fix(security): harden redirects approvals and exports`。

### Task 9: 搜索视觉与 PDP 水合确定性

**Files:**
- Modify: 经根因确认的首页/分类缓存或渲染文件、RelatedCarousel/ProductCard/ImageWithFallback、tests/e2e/visual.spec.ts。
- Test: 新增最小回归，不用放宽像素阈值代替修复。

**Interfaces:** 保持现有视觉设计，不做无关 UI 改版。

- [ ] **Step 1:** 在无 retry 下复现搜索首页横幅缺失和 PDP eager/lazy 警告，记录 DOM/缓存/SSR 证据并写失败回归。
- [ ] **Step 2:** 最小修复确定性数据/渲染和条件等待，不 mask 横幅，不删除断言。
- [ ] **Step 3:** 搜索与 PDP 独立连续运行 3 次，再跑完整 E2E。
- [ ] **Step 4:** 提交 `fix(ui): stabilize home banners and image hydration`。

### Task 10: 全量验证、文档与发布交接

**Files:**
- Modify: CHANGELOG.md、README.md、docs/CURRENT_CAPABILITY_MATRIX.md、docs/deployment.md、docs/PRODUCTION_CHECKLIST.md、docs/PROJECT_AUDIT_2026-11-21.md、docs/PROJECT_AUDIT_2026-11-22.md。

**Interfaces:** Produces 可审查发布候选与外部验收清单。

- [ ] **Step 1:** 完整 diff 审查，核对 1 P0/9 P1/5 P2 每项证据；新问题必须新增回归并处理。
- [ ] **Step 2:** 串行跑 typecheck、lint、format、qa:static、unit、integration、E2E、build、audit、空库 migration、preflight、可用 Docker/standalone smoke。
- [ ] **Step 3:** 更新文档，明确已验证项、外部 Stripe/SMTP/S3、异地恢复、LICENSE/素材和法务阻塞。
- [ ] **Step 4:** 提交 `docs: record commercial remediation evidence`，输出最终报告，不 push、不宣称外部验收已通过。
