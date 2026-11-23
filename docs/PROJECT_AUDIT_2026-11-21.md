# 项目商业适用性与缺陷复审（2026-11-21）

> **整改跟踪**：本报告中的代码/配置问题已进入 2026-11-23 修复流程；最终证据与剩余外部验收项见 `docs/PROJECT_AUDIT_2026-11-23.md`。本文保留为问题基线，不继续作为当前完成状态。

> 审查人：梦哥  
> 审查对象：当前工作区，而非仅 HEAD  
> 结论口径：代码与配置证据 + 当前环境实测；历史报告只作线索  
> 本轮未修改业务代码，未触碰业务数据库；集成/E2E 仅使用本机隔离的 ecommerce_test。

## 一、结论

**当前版本不建议直接正式商用（No-Go）；修复上线阻断项后，适合“单商户、中小规模、Stripe 单渠道”的灰度商业运营（Conditional Go）。**

项目不是演示脚手架：商品、购物车、订单、支付退款、库存、优惠券、后台、分销、邮件 outbox、调度、备份、监控和 CI 均有实际实现，核心资金与库存也有较好的并发回归测试。

但当前仍有 1 个 P0、9 个 P1、5 个 P2 代码/配置问题，以及独立的真实服务、灾备、授权与合规验收项。尤其是 Next.js/SVG critical 依赖暴露，不能带病上线。

### 适用场景

| 场景                                       | 当前判断                                     |
| ------------------------------------------ | -------------------------------------------- |
| 本地开发、内部演示                         | 可以，但即使演示也不应暴露到公网             |
| 单商户、Stripe 可用的市场、小流量灰度      | 修完 P0/P1 并完成真实验收后可行              |
| 支付宝/微信/PayPal/银行卡全渠道立即商用    | 不适合；这些渠道仍是 Reserved                |
| 自动退换货、自动物流轨迹、分销自动代付/KYC | 不是当前完整能力，需另做业务建设             |
| 源码/镜像转售、素材直接用于正式品牌站      | 先解决 LICENSE 与素材授权链                  |
| 多商户 SaaS                                | 当前模型是单站点，不应按多租户 SaaS 能力承诺 |

## 二、当前验证证据

| 检查                                     | 当前结果                                                 |
| ---------------------------------------- | -------------------------------------------------------- |
| git diff --check                         | 通过                                                     |
| npm run typecheck                        | 通过，0 error                                            |
| npm run lint                             | 通过，0 error / 15 warning                               |
| npm run test:unit                        | 30 files / 323 tests 全通过                              |
| npm run test:integration                 | 22 files / 175 tests 全通过                              |
| Prisma 空测试库迁移 + raw indexes + seed | 通过，43 个 migration                                    |
| Playwright E2E                           | 16 个唯一用例最终全过；1 个视觉用例首轮失败后 retry 通过 |
| npm run build                            | 通过；但当前本地 env 有生产配置警告                      |
| npm run qa:static                        | 通过；无顾客侧中文错误泄漏、无静态死链/缺资源            |
| npm audit --omit=dev --audit-level=high  | **失败：6 项（1 critical / 2 high）**                    |
| npm audit --audit-level=high             | **失败：17 项（1 critical / 3 high）**                   |

注意：测试全绿不会覆盖所有设计漏洞。上传删图、URL 密码哈希、Cookie 同意和 Compose 漏传变量均属于现有回归测试未覆盖的缺口。

## 三、P0：必须先修

### P0-1 Next.js 16.4.0 命中 critical Image Optimization + SVG RCE 通告，且项目启用了对应攻击面

- 证据：
  - [package.json:86](../package.json#L86) 固定 Next 16.4.0；npm ls 实测一致。
  - [next.config.js:57-63](../next.config.js#L57-L63) 启用图片优化并设置 dangerouslyAllowSVG: true。
  - npm audit 命中 [GHSA-2464-fhr4-w9xw](https://github.com/advisories/GHSA-2464-fhr4-w9xw) 等多个 Next 通告，影响范围 16.0.0–16.4.4，提示修复版本 16.4.6。
- 影响：未认证 RCE、DoS、缓存/信息泄露等风险；本项目不是“未使用相关功能”的无关扫描命中。
- 同批依赖：Zod 3.25.76、Undici 7.30.0 有 high；DOMPurify、Nodemailer、qs 等也有可用修复。
- 处理：升级 Next 与 eslint-config-next 到已修复的兼容版本，升级/迁移 Zod 及其余依赖后重新跑全套测试与 audit。不要直接以 audit fix --force 代替兼容性审查，Zod 4 属于 breaking change。

## 四、P1：上线前必须处理

### P1-1 上传完成接口可删除已有商品/分类/品牌图片

- [uploads/complete/route.ts:23-34](../src/app/api/admin/uploads/complete/route.ts#L23-L34) 仅要求 staff，key/size/mime 全由客户端传入。
- [storage/index.ts:167-201](../src/lib/storage/index.ts#L167-L201) 不校验 pending/owner；HeadObject 大小或 MIME 不一致会在 catch 中 DeleteObject。
- 员工对公开图片 key 故意传错 size 即可删除已有对象。
- 修复：presign 时持久化 key + ownerId + expiresAt + pending；complete 原子消费并校验归属，只能清理本次 presign 创建且尚未完成的对象。

### P1-2 默认注册未证明邮箱归属，却写入 emailVerified=true，架空下单门禁

- [register/route.ts:118-147](../src/app/api/auth/register/route.ts#L118-L147) 默认模式没有邮件交互，建号时直接 emailVerified: true。
- [orders/route.ts:96-103](../src/app/api/orders/route.ts#L96-L103) 明确依赖 emailVerified 阻止未验证邮箱下单。
- 结果：攻击者可拿他人邮箱注册并下单，通知发给他人；同时占用该邮箱的注册权。
- 修复：商业默认启用真实邮箱确认，或将“允许未验证下单”和“邮箱已验证”拆成两个独立语义，不能伪造验证状态。

### P1-3 严格注册把 bcrypt 密码哈希放进 URL JWT

- [register/route.ts:75-90](../src/app/api/auth/register/route.ts#L75-L90) 把 passwordHash 签入 token 并拼入 ?token=。
- [jwt.ts:121-147](../src/lib/auth/jwt.ts#L121-L147) JWT 仅签名，不加密 payload。
- [register/complete/page.tsx:15-18](<../src/app/(shop)/auth/register/complete/page.tsx#L15-L18>) 从 query 读取；通用 Nginx 访问日志与浏览器历史均可能保留完整 URL。
- 影响：日志/历史读取者可离线猜密码；在线限流无法约束离线破解。
- 修复：服务端 pending-registration 保存密码哈希；邮件 URL 只放高熵、一次性、短时效 opaque token，完成时原子消费并清理。

### P1-4 严格注册开关在生产 Compose 中不生效

- [docker-compose.yml:77-163](../docker-compose.yml#L77-L163) 没有传 REGISTER_REQUIRE_EMAIL_VERIFICATION。
- 运维在 .env 设置 true，容器仍回落 false，实际走默认立即建号模式。
- 修复：显式传变量，并增加 Compose 严格注册 smoke：申请后不建号、不发会话、邮件确认后才建号。

### P1-5 生产邮件可必然无法投递却仍启动并就绪，严格注册会“假成功”

- [env.ts:96-108](../src/lib/env.ts#L96-L108) 允许 console/空凭据；[env.ts:242-268](../src/lib/env.ts#L242-L268) 生产守卫不检查真实通道。
- [mail/index.ts:269-274](../src/lib/mail/index.ts#L269-L274) 缺凭据退 console；[mail/index.ts:361-399](../src/lib/mail/index.ts#L361-L399) 返回 delivered:false。
- [register/route.ts:83-112](../src/app/api/auth/register/route.ts#L83-L112) 不检查 delivered，仍统一回复“确认链接已发送”。
- 修复：生产 fail-fast 校验真实邮件通道和凭据；严格注册进入持久 outbox。统一回执可保留以防邮箱枚举，但不能把未投递当成已完成运营闭环。

### P1-6 “仅后台配置 Stripe”与启动/preflight 守卫互相冲突

- [env.ts:272-307](../src/lib/env.ts#L272-L307) 无 env STRIPE_SECRET_KEY 就判 mock 并拒绝启动，同时又提示可在后台配置。
- 文档承诺后台渠道可独立使用；真实渠道化代码则从 DB 读配置。
- 结果：按文档部署会启动失败；用 ALLOW_MOCK_PAYMENT_IN_PROD=true 绕过又会削弱免费下单防线。
- 修复：统一为一种安全契约。最小方案是明确生产必须有 env Stripe 并修文档；若支持 DB 渠道，启动/readiness 必须验证 DB 渠道且始终关闭 mock 免费下单路径。

### P1-7 “Necessary only”不会阻止或清除 30 天推广归因 Cookie

- [cookie-consent.tsx:73-80](../src/components/shop/cookie-consent.tsx#L73-L80) 只写 localStorage。
- [proxy.ts:117-129](../src/proxy.ts#L117-L129)、[proxy.ts:270-279](../src/proxy.ts#L270-L279) 不检查同意状态就写 dist_ref。
- [contract.ts:19-35](../src/lib/distribution/contract.ts#L19-L35) 分销默认开启、Cookie 30 天。
- 修复：使用服务端可读 consent Cookie；未接受前不得写入/消费 dist_ref，选择 necessary 时应过期已有归因并禁止后续重写。

### P1-8 无支付会话且无原 paymentId 的迟到支付，Outbox 仍无法自动退款

- [order.service.ts:1271-1280](../src/server/services/order.service.ts#L1271-L1280) 对无会话的取消订单会告警并登记 Refund/Outbox，这不再是静默吞钱。
- 但 [order.service.ts:2042-2068](../src/server/services/order.service.ts#L2042-L2068) worker 仍只读 order.paymentId；该字段在此边缘场景为空，而本次 webhook 的 transactionId 只进入 PaymentLog。
- [providers/stripe.ts:135-137](../src/lib/payment/providers/stripe.ts#L135-L137) 随后因缺 Payment Intent ID 拒绝退款，只能转人工。
- 修复：把本次真实 transactionId 作为退款/outbox 的一等数据持久化，worker 用该凭据退款并补覆盖“sessionId=null、paymentId=null、真实迟到支付”的端到端测试。

### P1-9 COD 已送达无需线下退款完成确认，就可形成“已退款”台账

- [order.service.ts:2040-2041](../src/server/services/order.service.ts#L2040-L2041) 将 providerKey=cod 直接视为退款执行成功。
- [order.service.ts:2113-2137](../src/server/services/order.service.ts#L2113-L2137) 随即将 Refund 和满足全额条件的 Order 标为 REFUNDED。
- 新申请入口已拦截 PROCESSING/SHIPPED，且已发货/送达不再错误回补库存；但 DELIVERED 后仍没有独立的“现金已实际退给客户”确认步骤，账面可能先于事实。
- 修复：COD 增加线下退款待处理/已确认状态与操作人/时间/凭证，只有确认后才能进入 REFUNDED 和触发分销冲正。

## 五、P2：紧随其后修复

| 问题                       | 证据与影响                                                                                                                                                                                                              | 最小处理                                                           |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 登录 next 开放重定向       | [login/page.tsx:27-29](<../src/app/(shop)/auth/login/page.tsx#L27-L29>) 只查单 /；[login-form.tsx:63-66](../src/components/shop/login-form.tsx#L63-L66) 直接跳转。Node 实测 /\evil.example 解析为 https://evil.example/ | 拒绝反斜杠和控制字符，URL 解析后强制同源                           |
| 找回密码并发双批准         | [password-reset.service.ts:227-265](../src/server/services/password-reset.service.ts#L227-L265) PENDING 检查在事务外，update 无状态条件；可发两个不同临时密码                                                           | 事务内 updateMany where status=PENDING 原子认领，仅 count=1 者继续 |
| Compose 漏传 METRICS_TOKEN | [docker-compose.yml:77-163](../docker-compose.yml#L77-L163) 无该变量；配置后容器仍按未配置返回 404                                                                                                                      | 显式传变量，补 200/401/404 smoke                                   |
| 预售筛选导出失效           | [admin/orders/page.tsx:159-161](../src/app/admin/orders/page.tsx#L159-L161) 传 presale=true；[orders/export/route.ts:36-65](../src/app/api/admin/orders/export/route.ts#L36-L65) 完全不读该参数                         | 导出与列表共用同一 where 构造，并加筛选一致性测试                  |
| 搜索视觉用例不稳定         | E2E 首轮 425223 pixels（33%）不同，实际图缺首页集合横幅，retry 通过                                                                                                                                                     | 固定缓存/数据/渲染等待条件，独立重复跑；不能用 retry 掩盖根因      |

另有一项待定位警告：PDP RelatedCarousel 图片出现 SSR loading=eager、client loading=lazy 的水合不一致。当前只确认警告存在，尚未证明用户可见功能损失，不列为已确认 P1。

## 六、已核实修好的历史重点风险

- 迟到支付：已有告警、重复支付检测和 Outbox 兜底框架，但无会话且无 paymentId 的执行缺口仍需按 P1-8 修。
- 库存：预售同商品多行采用链式扣减/回补；集成测试覆盖库存守恒。
- COD：未送达收款前不能伪退款，送达才记录收款语义；已送达后的线下退款确认缺口见 P1-9。
- 订单状态：普通状态使用 CAS，后台不能直接把订单手推成 PAID。
- Stripe：有 webhook event 持久幂等与退款 outbox 体系。
- 订单导出：已包含商品明细，5000 条截断有文件名和响应头提示；剩余问题是 presale 筛选未接线。
- 测试数据库：在任何破坏性 SQL 之前要求 PostgreSQL URL 且库名以 _test 结尾；本轮另核实目标为 localhost/ecommerce_test。

这些结论说明项目主体值得继续修，不建议推倒重写。

## 七、代码之外的 Commercial Gate

1. **真实第三方验收**：Stripe test-mode 支付、重复/乱序 webhook、部分/全额退款、超时恢复；SMTP/Resend 实际收发；S3/R2 上传、失败与恢复。
2. **灾备**：当前 sidecar 主要是本机命名卷；需异机/版本化备份、失败告警、从生产格式备份恢复到隔离空库，并记录 RPO/RTO。
3. **授权**： [NOTICE.md:3-25](../NOTICE.md#L3-L25) 明确没有顶层 LICENSE，素材需登记来源/许可/再分发范围。版权所有者自营与下游转售是两种法律场景，不能混为一谈。
4. **合规**：隐私与留存、消费者保护、税务发票、分销层级/KYC/线下打款需按目标市场签署；签署前关闭 DISTRIBUTION_ENABLED。
5. **发布候选**：审查开始时已有 82 个已修改文件和 4 个新增业务/测试文件未提交，HEAD 不包含本轮审查的新安全改动。必须整理成明确提交/制品，在完全相同 commit 上跑 CI 后才能发布。
6. **生产配置**：本轮 build 虽通过，但本地 env 明示弱密钥、mock 支付、本地存储、站点标识等警告；生产启动前的 fail-fast 与 preflight 必须通过，不能用 build 成功替代。

## 八、建议修复顺序

1. **立即冻结公开发布**：修 Next/依赖 critical/high，重新生成 lockfile 并全套回归。
2. **封堵安全与资金问题**：上传 pending/owner、真实邮箱验证、opaque 一次性注册 token、迟到支付交易凭据、COD 线下退款确认。
3. **统一生产契约**：Compose 变量、真实邮件 fail-fast/outbox、Stripe env/DB 单一口径、Metrics、同源跳转与密码审批 CAS。
4. **补合规与运营缺口**：Cookie 同意、预售导出、视觉/水合稳定性。
5. **在 staging 做真实验收**：第三方支付/邮件/存储、容器 smoke、备份恢复、告警触达。
6. **固定制品灰度上线**：先 Stripe 单渠道、关闭未验收分销与其他预留支付渠道，观察后再逐步开放。

---

本报告是当前工作区的一次深度复审，不声称数学意义上的“所有 Bug 已穷尽”。未进行真实 RCE 利用、真实第三方资金/邮件/存储操作、生产多实例压测或正式法务签署。
