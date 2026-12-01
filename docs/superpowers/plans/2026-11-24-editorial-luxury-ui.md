# Editorial Luxury UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在独立 editorial-luxury-ui 分支落地国际时尚编辑风，完成真实影像、首页、PLP/PDP、后台精修与生产验收。

**Architecture:** 保持 Next.js 16 App Router、现有服务层与业务数据。新增 shop 作用域设计令牌和展示组件，首页仅替换呈现层；后台 `.admin-theme` 不重构。图片由构建期脚本优化并附授权 manifest。

**Tech Stack:** Next.js 16.4.6、React 19、TypeScript、Tailwind、shadcn/Radix、sharp、Vitest、Playwright。

**Spec:** docs/specs/2026-11-24-editorial-luxury-design.md

## Global Constraints

- 工作目录 `/Users/zhouchao/DeepSeek/ecommerce/.agents/worktrees/editorial-luxury-ui`，分支 editorial-luxury-ui；不修改稳定分支，不 push。
- Unsplash 只用于 Hero/Collection 编辑氛围位，不冒充具体 SKU 实物；商品图必须语义匹配并标注 Collection editorial image。
- Collection 继续取 DB homeSortOrder 前两个，Featured 取 newest 前 8；不硬编码 slug、不虚构活动。
- Editorial 令牌仅 shop 作用域，后台保持 SaaS；无网络字体、无紫色渐变/玻璃拟态/大圆角/重阴影。
- 允许经独立审查更新视觉基线，不删除断言、不 mask、不放宽阈值。
- LCP ≤2.5s、CLS ≤0.1、Hero 单图目标 ≤200KB；所有行为修改先 RED 后 GREEN。

## Review Focus

- 375/390px 的横幅文字重叠、图片裁切和横向溢出 — Task 2/3 响应式测试。
- 图片误配具体商品、缺失授权记录 — Task 1 manifest 与 alt 测试。
- 首页精选数量/顺序、空集合与缺图回落 — Task 2 数据选择测试。
- 旧购物、注册、结算、后台表单退化 — Task 5 全套回归。
- 网络字体、图片过大、动画减弱偏好和键盘可访问性 — Task 2/5。

### Task 1: 生成授权编辑影像与 manifest

**Files:**
- Create: `scripts/prepare-editorial-assets.mjs`、`public/images/editorial/`、`docs/ASSET_LICENSES.md`、`tests/unit/editorial-assets.test.ts`。

**Interfaces:** Produces 可复用本地 AVIF/WebP 图片及作者、原页面、许可、SHA-256 和尺寸记录。

- [ ] **Step 1:** 写测试要求 manifest 至少 4 个条目，包含作者/许可/哈希/尺寸，文件存在且 Hero 目标大小受控。
- [ ] **Step 2:** 运行 `npx vitest run tests/unit/editorial-assets.test.ts`，确认缺文件/manifest 时 RED。
- [ ] **Step 3:** 实现脚本下载候选 Unsplash 免费许可图片，sharp 生成多尺寸 AVIF/WebP 并写 manifest；不使用 Unsplash+。
- [ ] **Step 4:** 重跑测试与 `file public/images/editorial/*`，验证许可与尺寸。
- [ ] **Step 5:** 提交 `feat(assets): add licensed editorial imagery`。

### Task 2: 落地 Editorial 首页与 shop 设计令牌

**Files:**
- Create: `src/components/shop/editorial-home.tsx`、`src/components/shop/editorial-content.ts`、`src/app/editorial.css`、`tests/unit/editorial-home.test.ts`。
- Modify: `src/app/(shop)/page.tsx`、`src/app/(shop)/layout.tsx`、`src/app/globals.css`。

**Interfaces:** Consumes Task 1 本地图片；Produces `selectEditorialContent(rows, categories)` 与 `data-editorial` shop 作用域。

- [ ] **Step 1:** 写测试验证 Featured 仅 newest 前 8、Collection 仅 homeSortOrder 前两个、缺图回落安全、移动无桌面叠字。
- [ ] **Step 2:** 运行单测确认旧选择器/新模块不存在导致 RED。
- [ ] **Step 3:** 实现展示组件和 shop 作用域样式：7/5 编辑 Hero、两个集合、Featured 8、品牌原则；移动自然流，不重构业务查询。
- [ ] **Step 4:** 重跑单测与首页截图检查 375/390/1440。
- [ ] **Step 5:** 提交 `feat(home): introduce editorial luxury homepage`。

### Task 3: 精修 PLP、PDP 与商品影像语义

**Files:**
- Modify: `src/components/shop/product-card.tsx`、`src/components/shop/collection-listing.tsx`、`src/components/shop/gallery.tsx`、`src/components/shop/buy-panel.tsx`、`src/app/editorial.css`。
- Test: `tests/unit/product-presentation.test.ts`、`tests/e2e/visual.spec.ts`。

**Interfaces:** 保持现有商品/库存/规格/加购接口，不改价格、规格或下单逻辑。

- [ ] **Step 1:** 写测试验证图片 alt 明确编辑图语义、无图回退、PLP 无新增伪控件、PDP 移动顺序与触控目标。
- [ ] **Step 2:** 运行测试确认当前不符合处 RED。
- [ ] **Step 3:** 仅优化图片、排版、间距和可访问性，保留购买与灯箱行为。
- [ ] **Step 4:** 跑单测与 PLP/PDP 视觉检查。
- [ ] **Step 5:** 提交 `feat(catalog): refine editorial product presentation`。

### Task 4: 后台增量视觉与交互一致性

**Files:**
- Modify: `src/app/globals.css` 中 `.admin-theme` 相关规则、`src/components/admin/admin-page-header.tsx`。
- Test: `tests/unit/admin-presentation.test.ts`。

**Interfaces:** 不改变后台导航、表格、表单、权限或批量操作。

- [ ] **Step 1:** 写静态断言：后台不被 Editorial 覆盖、保留 `.admin-theme`、表格和页面标题层级一致。
- [ ] **Step 2:** 运行断言确认作用域缺口 RED。
- [ ] **Step 3:** 仅微调后台间距、焦点、对比度与状态呈现。
- [ ] **Step 4:** 跑后台表单和静态测试。
- [ ] **Step 5:** 提交 `feat(admin): align operations visual details`。

### Task 5: 全量回归、生产 standalone 与发布文档

**Files:**
- Modify: `tests/e2e/visual.spec.ts` 与必要的视觉基线、`docs/DESIGN.md`、`CHANGELOG.md`。
- Create: `docs/EDITORIAL_UI_ACCEPTANCE.md`。

**Interfaces:** 输出可独立预览的生产版本和可审计验收证据。

- [ ] **Step 1:** 跑 typecheck、lint、qa:static、unit、integration；失败先修根因。
- [ ] **Step 2:** 运行完整 E2E 和 build；更新有意的视觉基线并记录差异原因。
- [ ] **Step 3:** 启动 standalone，验证 healthz、首页、PLP/PDP、后台、375/390/1440 视觉与水合日志。
- [ ] **Step 4:** 独立设计/代码审查，修复 Critical/Important；提交 `docs: record editorial UI acceptance`。
- [ ] **Step 5:** 保留分支不合并，交付预览地址与剩余外部运营验收项。
