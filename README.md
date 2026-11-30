# Ox Shopping

> Next.js 16 + PostgreSQL 的全栈电商站。包含商城、订单、退款、管理后台、多币种、Docker 演示，以及覆盖真实数据库和浏览器的 CI 验证。

[![CI](https://github.com/iMENGiCHAO/ox-shopping/actions/workflows/ci.yml/badge.svg?branch=editorial-luxury-ui)](https://github.com/iMENGiCHAO/ox-shopping/actions/workflows/ci.yml)
![Next.js 16](https://img.shields.io/badge/Next.js%2016-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React%2019-61DAFB?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL%2016-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white)

**先看这里：** 本地演示可以直接跑，不需要 Stripe、邮件服务或云存储账号。**演示不等于生产**：正式收款、邮件投递、对象存储、HTTPS 和素材授权需要另外配置与验收。

<p align="center">
  <img src="docs/screenshots/home-hero.png" alt="Ox Shopping 商城首页实拍" width="100%" />
</p>

## 快速导航

| 你是谁           | 直接去哪里                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------ |
| **第一次使用**   | [5 分钟跑起来](#5-分钟跑起来) → [演示账号](#演示账号) → [体验完整购物流程](#下单与售后流程)            |
| **想看实际界面** | [商城前台实拍](#商城前台实拍) · [管理后台实拍](#管理后台实拍)                                          |
| **我要开发**     | [本地开发](#本地开发不用-docker) → [测试与质量检查](#测试与质量检查) → [开发指南](docs/development.md) |
| **我要部署**     | [生产部署架构](#生产部署架构) → [部署到生产](#部署到生产) → [部署手册](docs/deployment.md)             |
| **我要接支付**   | [Stripe 测试配置](#stripe-测试) → [支付渠道文档](docs/payment-channels.md)                             |
| **我要看限制**   | [当前能力边界](#当前能力边界) · [许可证与第三方素材](#许可证与第三方素材)                              |

## 5 分钟跑起来

### 方式一：Docker 一键演示（推荐）

只需要安装 Docker 和 Docker Compose，不需要创建 `.env`。

```bash
git clone -b editorial-luxury-ui https://github.com/iMENGiCHAO/ox-shopping.git
cd ox-shopping
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build
```

首次启动会自动创建 PostgreSQL、Redis、RustFS 和应用容器，执行数据库迁移并写入演示数据。

| 入口           | 地址                                               |
| -------------- | -------------------------------------------------- |
| 商城           | http://localhost:3000                              |
| 管理后台       | http://localhost:3000/admin                        |
| RustFS 控制台  | http://localhost:9001（`minioadmin / minioadmin`） |
| 数据库就绪探针 | http://localhost:3000/healthz                      |
| 进程存活探针   | http://localhost:3000/api/healthz                  |

查看启动状态：

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml ps
docker compose -f docker-compose.yml -f docker-compose.local.yml logs -f app
```

### 演示账号

| 角色   | 邮箱                  | 密码             |
| ------ | --------------------- | ---------------- |
| 管理员 | `admin@example.com`   | `Admin@123456`   |
| 顾客   | `user@example.com`    | `User@123456`    |
| 客服   | `support@example.com` | `Support@123456` |

**这些账号只用于本地演示，不能用于生产。** 生产不会自动写入演示账号，请使用 `npm run admin:create` 创建管理员。

### 可以马上体验的流程

1. 前台选择商品和规格，加入购物车，填写地址并完成**模拟支付**。
2. 打开订单详情，查看订单状态、金额、发票与退款入口。
3. 登录管理后台，处理发货、退款、商品、分类、优惠券和站点设置。
4. 在后台「上线检查」查看哪些生产条件仍未满足。

演示邮件不会真实投递，可在应用日志或 `.mail-out/` 中查看。模拟支付不会产生真实扣款。

停止演示：

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml down
```

此命令保留数据库卷。**不要随手加 `-v`**，除非确实要清空演示数据。

## 图文导览

### 商城前台实拍

以下图片均来自当前应用的真实页面，不是设计稿或示意图。

| 首页                               | 集合页                                      | 搜索                                     |
| ---------------------------------- | ------------------------------------------- | ---------------------------------------- |
| ![首页](docs/screenshots/home.png) | ![集合页](docs/screenshots/collections.png) | ![搜索弹层](docs/screenshots/search.png) |

| 商品列表                              | 商品详情                              | 购物车                               |
| ------------------------------------- | ------------------------------------- | ------------------------------------ |
| ![商品列表](docs/screenshots/plp.png) | ![商品详情](docs/screenshots/pdp.png) | ![购物车](docs/screenshots/cart.png) |

### 管理后台实拍

从商品和订单处理，到支付与上线配置，首次使用时可以直接对照下面的工作区。

| 运营仪表盘                                              | 商品管理                                         |
| ------------------------------------------------------- | ------------------------------------------------ |
| ![管理后台仪表盘](docs/screenshots/admin/dashboard.png) | ![商品管理](docs/screenshots/admin/products.png) |

| 订单与售后                                     | 支付渠道                                                     |
| ---------------------------------------------- | ------------------------------------------------------------ |
| ![订单管理](docs/screenshots/admin/orders.png) | ![支付渠道配置](docs/screenshots/admin/payment-channels.png) |

完整的后台分步操作见[管理后台手册](docs/admin-guide.md)。

## 能做什么

| 模块         | 已实现                                                            |
| ------------ | ----------------------------------------------------------------- |
| 商品与集合   | 商品列表/详情、集合落地页、搜索、规格变体、变体价格与库存、预售   |
| 购物车与结算 | 游客/登录购物车、游客合并、地址、配送、优惠券、多币种、幂等下单   |
| 支付与订单   | Stripe Checkout/Webhook、模拟支付、货到付款、订单状态机、超时取消 |
| 售后与财务   | 部分/全额退款、退款可靠队列、COD 线下确认、PDF 发票、CSV 导出     |
| 通知         | 站内通知、订单/退款/物流邮件、邮件 outbox、补货提醒               |
| 管理后台     | 商品、分类、订单、退款、用户、支付、物流、FAQ、审计、站点设置     |
| 账户与隐私   | 注册登录、地址簿、通知中心、数据导出、账号注销、Cookie 同意       |
| 可选分销     | 关系链、佣金、结算、提现、风控与对账；生产合规确认前默认关闭      |

### 当前能力边界

- **真实线上支付只接通了 Stripe**；支付宝、微信、银行卡、PayPal 是预留渠道，不能仅凭后台启用就收款。
- 运费和税率由后台/环境统一配置，不是按国家自动计算的税务或跨境物流引擎。
- 已支持退款流程，但没有自动化的退货、换货、RMA 质检入库系统。
- 分销功能涉及隐私、税务、KYC 和多级返佣合规，正式启用前必须单独审查。

详细能力以[当前能力矩阵](docs/CURRENT_CAPABILITY_MATRIX.md)为准。

## 下单与售后流程

```mermaid
flowchart LR
    A[选购规格] --> B[购物车]
    B --> C[地址与配送]
    C --> D{支付方式}
    D -->|Stripe| E[Checkout 与 Webhook]
    D -->|本地演示| F[模拟支付]
    D -->|货到付款| G[商家确认收款]
    E --> H[订单与库存]
    F --> H
    G --> H
    H --> I[发货与物流通知]
    I --> J{售后处理}
    J -->|部分或全额退款| K[退款队列与原路退回]
    J -->|订单完成| L[完成与发票]
```

演示环境可以完整体验这条链路，但只有 Stripe 配置、Webhook、邮件和存储真正验收后，才能把同一链路用于真实客户。

## 本地开发（不用 Docker）

### 准备环境

- Node.js **20.18.1 或更高版本**
- PostgreSQL **16**
- Redis 7（可选；没有时设置 `REDIS_ENABLED=false`）

macOS 可用 Homebrew 安装 PostgreSQL；其他系统使用自己的包管理器。创建开发角色和数据库：

```bash
psql postgres -c "CREATE ROLE ecommerce LOGIN PASSWORD 'ecommerce';"
createdb -O ecommerce ecommerce
createdb -O ecommerce ecommerce_test
```

如果角色已存在，跳过第一条即可。

### 安装并启动

```bash
npm ci
cp .env.example .env
# 没有本地 Redis 时，在 .env 中设置：REDIS_ENABLED=false

npm run db:deploy
npm run db:seed
npm run dev
```

打开 http://localhost:3000。后台入口为 http://localhost:3000/admin。

开发修改数据库结构时，用 `npm run db:migrate -- --name <迁移名>` 生成并提交迁移。生产与 CI 使用 `npm run db:deploy`，不要对生产库使用 `db push`。

## 配置真实服务

完整变量说明在[`.env.example`](.env.example)。以下是上线时最容易漏掉的几组：

| 配置                                          | 用途                                              |
| --------------------------------------------- | ------------------------------------------------- |
| `SITE_URL` / `SITE_NAME`                      | 正式 HTTPS 域名与品牌名，影响回调、邮件和 SEO     |
| `POSTGRES_PASSWORD` / `DATABASE_URL`          | 生产数据库密码与连接串；特殊字符需 URL 编码       |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`    | 会话签名密钥，生产必须换成随机强值                |
| `PAYMENT_CHANNEL_ENC_KEY`                     | 后台支付配置加密主钥，生产必须换成随机强值        |
| `REDIS_PASSWORD` / `REDIS_URL`                | 生产 Redis 凭据；生产禁止无密码连接               |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | Stripe 收款与回调验签，可用环境变量或后台 DB 配置 |
| `MAIL_PROVIDER` + Resend/SMTP 配置            | 真实订单、退款和物流邮件；生产首次启动就需要      |
| `STORAGE_DRIVER=s3` + `S3_*`                  | 生产上传文件存储；本地磁盘不适合容器生产部署      |
| `SENTRY_DSN`                                  | 可选异常监控                                      |
| `SUPPORT_EMAIL` / `SUPPORT_PHONE`             | FAQ、发票和隐私页面使用的真实客服联系方式         |

生成随机密钥：

```bash
openssl rand -base64 48
```

### Stripe 测试

在 Stripe 测试环境获取密钥并配置：

```bash
PAYMENT_MODE=stripe
STRIPE_SECRET_KEY=sk_test_xxx
STRIPE_WEBHOOK_SECRET=whsec_xxx
CURRENCY=USD
```

本地监听 Webhook：

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```

测试卡：`4242 4242 4242 4242`，使用任意未来日期和 CVC。接入细节见[支付渠道文档](docs/payment-channels.md)。

## 测试与质量检查

### 单元和集成测试

```bash
npm run test:unit
npm run test:integration
```

- 单元测试不需要数据库。
- 集成测试连接真实 PostgreSQL，**每次会重置并重新迁移测试库**，然后写入种子数据。
- 数据库名必须以 `_test` 结尾，防止误清开发库或生产库。不要关闭这道保护。

### 浏览器 E2E 和视觉回归

```bash
npm run test:e2e:install
DATABASE_URL="postgresql://ecommerce:ecommerce@localhost:5432/ecommerce_test?schema=public" npm run test:e2e
```

Playwright 会按需自动启动 `npm run dev`；已有可用服务器时会复用，不要求手工另开终端。要复用已有服务，可额外设置 `SITE_URL=http://localhost:3000`。

### 常用检查

```bash
npm run verify          # 类型、静态 QA、单元测试
npm run lint
npm run typecheck
npm run build

# 应用运行后执行；QA_BASE 指向要验收的地址
QA_BASE=http://localhost:3000 npm run qa:layout
QA_BASE=http://localhost:3000 npm run qa:mobile
QA_BASE=http://localhost:3000 npm run qa:links
QA_BASE=http://localhost:3000 npm run qa:a11y
QA_BASE=http://localhost:3000 npm run qa:sweep

# 与原站当前素材和集合页结构做在线对照，需要网络
QA_BASE=http://localhost:3000 npm run qa:reference

# Docker / Compose 全栈冒烟
npm run smoke:docker
```

更多测试约定和视觉基线更新方式见[测试文档](docs/testing.md)。

## 部署到生产

### 生产部署架构

```mermaid
flowchart TB
    U[客户与管理员] -->|HTTPS| N[Nginx]
    N --> A[Next.js 应用]
    A --> D[(PostgreSQL)]
    A --> R[(Redis)]
    A --> S[(S3 对象存储)]
    A --> P[Stripe]
    A --> M[Resend 或 SMTP]
    B[备份 sidecar] --> D
    B --> O[(异地备份)]
    A --> Z[日志与 Sentry]
```

生产使用单独的 `docker-compose.yml`，**不要叠加 `docker-compose.local.yml`**。

```bash
cp .env.example .env
# 填齐上表中的生产配置，然后启动
docker compose up -d --build
docker compose logs -f app
```

创建管理员：

```bash
docker compose exec app npx tsx scripts/admin-create.ts
```

启动前必须完成：强密钥、HTTPS 域名、真实 Stripe、真实邮件、生产 Redis 和 S3。上线后至少验证：

```bash
curl -f http://localhost:3000/healthz     # 数据库、支付、邮件等就绪状态
curl -f http://localhost:3000/api/healthz # 仅进程存活，不能替代上一项
npm run preflight
```

完整步骤、Nginx、备份恢复和升级说明见[生产部署手册](docs/deployment.md)与[上线清单](docs/PRODUCTION_CHECKLIST.md)。

## GitHub Actions CI

CI 在 `main`、`editorial-luxury-ui` 的 push、Pull Request 和手动触发时运行，共 **9 个 CI 任务**：

1. Lint、TypeScript 与静态 QA。
2. 生产依赖安全审计。
3. 空库迁移与 Prisma schema 一致性检查。
4. 真实备份 → 临时库恢复 → 校验演练。
5. 单元与集成测试。
6. 生产构建。
7. Playwright E2E 与视觉回归。
8. Docker 镜像构建、启动和健康检查。
9. Docker Compose 全栈冒烟。

配置文件：[`.github/workflows/ci.yml`](.github/workflows/ci.yml)。

## 常用文档

| 目的                       | 文档                                                 |
| -------------------------- | ---------------------------------------------------- |
| 架构、数据模型和请求链路   | [docs/architecture.md](docs/architecture.md)         |
| 本地开发、迁移与命令配方   | [docs/development.md](docs/development.md)           |
| 测试、E2E 与视觉基线       | [docs/testing.md](docs/testing.md)                   |
| 生产部署、Nginx 和备份恢复 | [docs/deployment.md](docs/deployment.md)             |
| 后台日常操作               | [docs/admin-guide.md](docs/admin-guide.md)           |
| Stripe 和支付渠道          | [docs/payment-channels.md](docs/payment-channels.md) |
| 变更记录                   | [CHANGELOG.md](CHANGELOG.md)                         |
| 文档总索引                 | [docs/README.md](docs/README.md)                     |

## 常见问题

**3000 端口打不开？** 先看 `docker compose -f docker-compose.yml -f docker-compose.local.yml logs -f app`。常见原因是端口被占用、首次构建尚未完成，或生产缺少必填配置。

**没有 Redis 能开发吗？** 可以，在 `.env` 设置 `REDIS_ENABLED=false`。生产仍应配置带凭据的 Redis。

**没有 Stripe 能体验下单吗？** 本地演示可以，使用 mock 支付。生产不会因此变成可收款环境。

**邮件收不到？** 默认 console 邮件只写日志和 `.mail-out/`，不会投递；生产请配置 Resend 或 SMTP，并验证发件域名。

**集成测试会清空我的开发库吗？** 只会使用 `_test` 数据库，而且每次集成测试会重置它。请核对 `DATABASE_URL`，不要把开发数据放进测试库。

**恢复演练提示客户端版本不匹配？** `pg_dump` / `pg_restore` 必须与 PostgreSQL 服务同大版本。CI 使用官方 `postgres:16-alpine` 容器避免该问题。

## 许可证与第三方素材

仓库目前**没有顶层 `LICENSE`**，不能默认理解为允许转售、分发或再许可。若要对他人开放或商业使用，请先由代码版权所有人选择并添加明确许可证。

界面参考了公开购物体验；商品图、参考站横幅、品牌和文案不随代码自动获得授权。商用或公开分发前，必须逐项确认来源、权利人和使用范围，并替换无授权素材。字体 Noto Sans CJK 使用 SIL OFL 1.1。详见[NOTICE.md](NOTICE.md)与[素材清单](public/images/reference/manifest.json)。

[![](https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white)](https://github.com/deepseek-ai/deepseek-harness)
