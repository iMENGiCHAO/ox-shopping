# 商业化整改与发布验收报告（2026-11-23）

> 实施范围：按用户选择的 B 兼容方案，保留注册即用、后台 Stripe 和开发环境分销默认开启。
> 基线：711e3d7；分支：chore/commercial-hardening。
> 原则：代码与配置必须实测；真实第三方、异地灾备和法务签署不得伪造通过。

## 1. 当前结论

审查报告中的 1 个 P0、9 个 P1、5 个 P2 已全部进入修复并补回归。独立全分支审查无 Critical/Important 问题，其提出的 9 个完善项也已逐项处理。

**当前可形成发布候选（Release Candidate），适合单商户、中小规模、Stripe 单渠道灰度验收。正式 Go 仍需真实 Stripe/SMTP/S3、带密码 Redis、异地恢复和法务/素材授权验收。**

## 2. 已完成的整改

| 领域     | 结果                                                                                                      |
| -------- | --------------------------------------------------------------------------------------------------------- |
| 依赖     | Next 16.4.6、Zod 4.6.7、Node >=20.18.1；生产与全量 audit 0                                                |
| 注册     | 默认即用但 emailVerified=false；真实验证写 emailVerifiedAt；严格注册一次性 opaque token，口令哈希不进 URL |
| 历史账号 | true/null 可重发→点击补验→严格下单；审批 PENDING CAS，双批准只有一个成功                                  |
| 生产配置 | 真实邮件 fail-fast；env/DB Stripe 双路径；mock 最后回落也禁止；Metrics Compose 传递                       |
| 上传     | owner + pending UploadTicket 原子完成；网络错误不删，VALIDATING 不被清理器删除                            |
| 迟到支付 | 无会话与有会话路径统一 Refund + Outbox；PaymentIntent 持久化；CANCELLED 幂等                              |
| COD      | 只有管理员记录线下退款完成说明/人/时间后才记 REFUNDED；未确认 PENDING，按钮仅 DELIVERED 显示              |
| 隐私     | store_consent 为唯一授权；necessary 清除并阻止 dist_ref，reset 同步撤销；自然归属保留                     |
| 运营     | 同源 next、预售导出共享过滤、多商品金额仅首行、上线页提示未验证下单风险                                   |
| 视觉     | smooth-scroll 全页截图竞态修复；首页横幅与水合断言，无 retry/mask/放宽阈值                                |

主要提交：711e3d7（基线）、458d17e/c921e79（依赖）、889f308/14de6ae（注册）、addd62a（生产）、b4d8061（上传）、93ece58（迟到支付）、b5eef53（COD）、ab427bb（隐私）、f087833（安全运营）、5080089（视觉）、ada874f（审查完善项）、94c2173（发布文档）。

独立最终复审：9 个完善项全部 ADDRESSED，无新问题、无遗留审查项；真实第三方与法务验收继续明确保留为外部未完成项。

## 3. 当前实测证据

| 检查                  | 结果                                                                          |
| --------------------- | ----------------------------------------------------------------------------- |
| TypeScript            | 0 error                                                                       |
| ESLint                | 0 error / 15 warning（既有提示级）                                            |
| 静态 QA               | 顾客侧中文错误、静态死链/缺资源均无                                           |
| 单元测试              | 35 files / 345 tests                                                          |
| 集成测试              | 27 files / 207 tests                                                          |
| Prisma                | 空测试库 47 个 migration + raw indexes + seed 全过                            |
| Playwright E2E        | 17/17，无 retry；含 Zod 4 后台分类/优惠券/设置表单                            |
| 视觉专项              | 搜索/PDP 连续 3 轮通过且无水合错误                                            |
| 生产与全量 audit      | 0 vulnerabilities                                                             |
| 独立全分支审查        | 无 Critical / Important；9 个完善项已闭环                                     |
| 后台 Stripe preflight | env/DB/邮件/S3/迁移/launch-readiness 通过；仅本机密码 Redis 环境项未满足      |
| standalone 生产启动   | `/healthz` DB/payment/mail=ok、paymentSource=db；首页与 `/api/healthz` 均 200 |
| standalone 生产视觉   | 搜索/PDP 通过且无水合错误，证实不是仅 dev 通过                                |

## 4. 上线前仍必须完成的外部验收

1. **真实支付**：Stripe test-mode 支付、重复/乱序 webhook、部分/全额退款、超时恢复、真实退款到账。
2. **真实邮件与存储**：SMTP/Resend DNS/收发、S3/R2 上传/失败/恢复，不能用 mock 结果替代。
3. **Redis**：生产带密码、真实连接与多实例限流/缓存验证；本机无 redis-server/Docker，未伪造通过。
4. **灾备**：异机/版本化备份、失败告警、从生产格式备份恢复空库并记录 RPO/RTO。
5. **发布环境**：正式域名/TLS、Sentry/Metrics 告警触达、管理员默认凭据移除、真实 Compose/Kubernetes 验收。
6. **法务与素材**：顶层 LICENSE、商品图片/字体/邮件素材授权，以及隐私、税务、分销/KYC 签署。生产 Compose 在这些签署前默认 DISTRIBUTION_ENABLED=false。
7. **老账号运营**：开启 REQUIRE_VERIFIED_EMAIL_FOR_CHECKOUT 前，安排 emailVerified=true 但 emailVerifiedAt=null 的老账号补验。

## 5. 上线顺序

先锁定 commit 与制品 → 跑真实第三方和恢复验收 → 单实例、Stripe 单渠道、关闭未验收分销灰度 → 观察支付/退款/邮件/上传告警 → 再逐步开放分销与其他能力。

支付宝、微信、银行卡、PayPal 仍是预留渠道；自动退换货、自动物流轨迹、分销自动代付/KYC 不在本次交付承诺内。
