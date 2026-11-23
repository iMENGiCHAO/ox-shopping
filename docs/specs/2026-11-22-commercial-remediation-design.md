# 兼容现状的商业化整改设计（2026-11-22）

> 状态：用户授权梦哥采用最佳方案，按本设计直接实施
> 方案：B（保留注册即用、后台 Stripe 配置、分销默认开启）
> 权威输入：docs/PROJECT_AUDIT_2026-11-21.md

## 1. 目标与边界

在不推倒现有 Next.js 16 / Prisma / PostgreSQL 架构、不改变单商户定位的前提下，修完审查报告中的 1 个 P0、9 个 P1、5 个 P2，补自动化回归并形成可发布制品。

用户选择的兼容语义：
- 默认仍注册即用并自动登录；严格邮箱确认模式作为可配置选项保留。
- 生产可使用后台数据库中的 Stripe 渠道，不强制只使用 env。
- 分销模块在代码与开发环境默认开启，但推广归因必须受 Cookie 同意控制；正式生产在合规签署前由 Compose 默认 DISTRIBUTION_ENABLED=false，签署后显式开启。

非目标：不承诺多商户 SaaS，不接支付宝/微信/PayPal/银行卡真实网关，不实现自动代付/KYC，不伪造真实第三方、异地恢复或法务签署证据。

## 2. 已考虑的路线

- A 安全默认：强制邮箱验证、env-only Stripe、分销默认关闭。用户未选择。
- B 兼容现状：保留上述三项默认行为，以显式状态、运行时门禁和可靠凭据消除漏洞。用户已选择。
- C 仅表面修补：保留 emailVerified 假值和 mock 启动检查等，不能达到商用目标，排除。

## 3. 全局约束

- 在当前 chore/commercial-hardening 分支和现有未提交改动上工作，不覆盖或回退用户已有修改。用户已授权梦哥自行决定，现有全部改动纳入基线，直接在当前目录实施，不另建 worktree。
- 所有行为修复先写会失败的回归测试并看到预期失败，再写最小实现；配置修改用配置断言或 smoke 覆盖。
- 不运行指向非本机、非 ecommerce_test 的破坏性命令；不使用真实资金或真实客户数据做测试。
- 不盲目 audit fix --force；依赖升级必须处理兼容性并跑全套验证。
- 每项改动独立审查；最终审查完整 diff，不以 agent 自报成功代替验证。

## 4. 分项设计

### 4.1 依赖安全（P0）

- Next 与 eslint-config-next 从 16.4.0 升到 16.4.6；Zod 升到 4.6.7；@hookform/resolvers 升到兼容 Zod 4 的版本。
- 按 npm audit 更新 DOMPurify/isomorphic-dompurify、Nodemailer、jsdom/Undici、qs、Vite/Vitest/minimatch 等到已修复兼容版本。
- 保留 Next standalone、outputFileTracingIncludes 和当前 App Router 行为；阅读升级后 node_modules/next/dist/docs 的相关指南再改 API。
- 完成 typecheck、lint、unit、integration、E2E、build、生产及全量 audit；critical/high 必须清零，moderate/low 逐项说明。

### 4.2 上传所有权（P1-1）

- 新增 PendingUpload / UploadTicket 持久模型：key 唯一、ownerId、purpose、expectedMime、expectedSize、status、expiresAt、claimedAt、completedAt、createdAt/updatedAt。
- presign 只给当前 staff 创建 ticket；complete 以 key + ownerId + PENDING 原子认领。
- 仅对已认领且实际读取到的对象做确定性内容校验失败清理；网络错误、对象不存在、他人/已完成/过期 key 不得触发 DeleteObject。
- 成功完成 ticket；过期清理只能处理同一 ticket 对应的对象。补他人 key、重放 complete、错误 size、网络异常不删已有对象测试。

### 4.3 注册与邮箱语义（P1-2/P1-3/P1-4）

默认兼容模式：
- 建号仍自动登录，但 emailVerified=false；排队发送真实验证邮件。
- User 新增 nullable emailVerifiedAt 作为验证凭据；只有实际完成邮箱验证才写当前时间。
- 历史 emailVerified=true 且无法证明验证过程的记录保持现状，但 emailVerifiedAt 一律为空，不回填伪造时间。
- 新增 REQUIRE_VERIFIED_EMAIL_FOR_CHECKOUT，默认 false 以保留当前下单行为；为 true 时订单 API 要求 emailVerified=true 且 emailVerifiedAt 非空。缺少凭据的老账号此时需重新验证，避免把历史假 verified 永久豁免。
- 订单联系邮箱仍按当前用户邮箱，后台 readiness 明确提示默认允许未验证下单的运营风险，不再以假 verified 伪装。

严格模式：
- 新增 PendingRegistration：email、name、passwordHash、tokenHash、expiresAt、consumedAt；email 唯一，tokenHash 唯一。
- 邮件 URL 只携带 CSPRNG 生成的 32 字节 opaque token；数据库 pending 只存 SHA-256 tokenHash，不存 password 明文，也不把 passwordHash 放 URL。
- 邮件内容进入持久 MailOutbox，统一回执不枚举邮箱；outbox payload 只含 opaque link，不含密码或 passwordHash。
- complete 校验有效期、口令和邮箱唯一性，在同一事务中原子消费 token 和建号；重复/并发消费只有一个成功。
- REGISTER_REQUIRE_EMAIL_VERIFICATION 传入 Compose；严格模式必须配置真实邮件通道，失败可重试，不假称已投递。

### 4.4 生产邮件（P1-5）

- 生产 bootstrap 必须有可用邮件通道：MAIL_PROVIDER=resend 时要求 RESEND_API_KEY；smtp 时要求 SMTP_HOST，以及当前认证方式所需凭据；禁止 console 和缺凭据静默降级。
- 后台数据库邮件配置保留为运行时覆盖能力，但生产首次启动仍需 env 的真实通道，文档明确这一兼容契约。
- preflight 检查真实通道并做连通性验收提示；readiness/后台 launch-readiness 对运行时 DB 配置降级给出失败状态。

### 4.5 后台 Stripe 与 mock 门禁（P1-6）

- PAYMENT_MODE=auto 时允许无 env Stripe 的受控启动，以便读取后台渠道；显式 PAYMENT_MODE=mock 在生产仍默认拒绝。
- preflight/readiness 同时认可：完整 env Stripe，或 enabled + configured + ready 的 DB Stripe 渠道；两者都没有则不就绪。
- 所有 mock 回落点都增加生产纵深门禁，不能因启动改为 auto 而出现免费下单；支付创建失败保留当前可见错误与超时取消，不伪造支付成功。
- 文档统一 env / DB 两种真实配置路径及 mock 演示豁免。

### 4.6 Cookie 同意与分销（P1-7）

- 新增服务端可读的 store_consent（all/necessary），默认 necessary；通过同源校验的 consent API 写入，HttpOnly + Secure(prod) + SameSite=Lax。
- necessary 响应立即过期 dist_ref；proxy 只有 consent=all 才写新的 dist_ref。
- 注册/下单消费已有 dist_ref 时也必须再次验证 consent=all，防止历史 Cookie 绕过。
- 分销模块本身在代码和开发环境仍默认开启，API/后台不因 consent 关闭；受限制的是跨会话推广归因。生产 Compose 默认 false 是独立合规发布门禁，本地 compose.local.yml 显式 true。
- localStorage 仅用于当前横幅展示兼容，不再作为跟踪授权依据。

### 4.7 资金正确性（P1-8/P1-9）

迟到支付：
- registerLatePaidRefund 在 Refund + Outbox 同事务中，将 webhook 提供的真实 transactionId 以 paymentId IS NULL 的条件补记到订单；不覆盖已有不同交易号。
- worker 从订单读取到该真实 PaymentIntent 后退款；缺凭据保持失败可观察。补 paymentSessionId=null + paymentId=null 的端到端回归。

COD：
- Refund 增加 offlineConfirmedAt、offlineConfirmedById、offlineConfirmationNote（及必要关系/索引）。
- 已批准 COD 退款保持待线下确认，worker 不再直接成功；新增管理员 confirm-offline 操作，要求确认说明并记录操作人/时间。
- 只有确认后才允许现有 outbox 成功路径写 REFUNDED、通知和分销冲正；重复确认、越权、未确认执行均有测试。

### 4.8 P2 修复

- 登录 next：拒绝反斜杠和控制字符，URL 解析后强制与 SITE_URL 同源，仅保留站内 path/query/hash。
- 找回密码：事务内 updateMany where status=PENDING 原子认领，仅 count=1 的请求改密码、吊销会话和发信。
- Compose 传入 METRICS_TOKEN；补未配置 404、错误 401、正确 200 的测试/静态 smoke。
- 订单列表和导出共享同一 where 构造，包括 presale；测试导出只含预售单且金额不被多商品行重复放大。
- 搜索视觉：复现首页横幅缺失，固定缓存/数据和条件等待，不用 retry 或 mask 掩盖；PDP eager/lazy 水合先定位根因，再修最小确定性渲染。

## 5. 数据迁移与兼容

- 新 migration 仅增加 PendingUpload、PendingRegistration、User.emailVerifiedAt 和 Refund 线下确认字段/关系，不重写历史资金数据。
- 新字段均可空；历史 COD REFUNDED 行不伪造确认人/时间，文档标记需人工核对。
- 空测试库 migrate deploy、当前测试库 reset、生产结构库 migrate status/drift 均验证。

## 6. 验证与交付

按任务先 RED 后 GREEN；每个任务跑相关测试及项目测试命令。最终依次执行：
- typecheck、lint、format check、qa:static、unit、integration；
- E2E 16 个现有用例及新增回归，视觉用例独立重复；
- production build、standalone/start readiness smoke、可用的 Docker/Compose smoke；
- 空库 migration、audit、preflight、备份恢复脚本验证；
- 完整 diff 审查与 docs/CHANGELOG/能力矩阵/部署文档更新。

最终交付明确区分：已验证代码项、仅脚本/静态验证项、需要真实凭据或法务的事项。外部事项未完成时不得宣称“全面正式商用完成”。
