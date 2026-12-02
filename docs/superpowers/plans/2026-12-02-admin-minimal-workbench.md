# Admin Minimal Workbench Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不改业务逻辑的前提下，将后台升级为极简浅色、信息层级清晰、适合长期运营的工作台。

**Architecture:** 以 `.admin-theme` 令牌为唯一视觉事实源，沿用现有 Next.js/Tailwind/shadcn 组件和 AdminShellServer。只调整表现层与少量展示组件，保持 API、权限、路由、状态机和数据结构不变。

**Tech Stack:** Next.js 16、React 19、TypeScript、Tailwind、现有 shadcn/ui、Vitest、Playwright。

**Spec:** docs/specs/2026-12-02-admin-minimal-workbench-design.md

## Global Constraints
- 浅色侧栏、冷白画布、轻边框、极轻阴影；不使用深色数据舱、花哨渐变或新 UI 依赖。
- 卡片 12px、控件 8px、徽章 6px；正文 13–14px、表格 12–13px、关键数字 26–30px。
- 不改变前台 shop.x.com，不改变任何后端业务行为。
- 保留折叠侧栏、移动端、空态、加载态、错误态和长文本处理。

## Review Focus
- 折叠侧栏后导航图标与激活态仍可用。
- 375px 移动视口无横向溢出，页头按钮不挤压。
- 表格长文本、数字、状态徽章与 sticky 操作列不重叠。
- 键盘焦点可见，次级文字与边框不会淡到不可读。
- 仅后台样式改变，全部现有业务测试继续通过。

---

### Task 1: 统一浅色令牌与后台外壳

**Files:**
- Modify: `src/app/globals.css`（`.admin-theme` 令牌与外壳补充规则）
- Modify: `src/components/admin/admin-shell-server.tsx`
- Modify: `src/components/admin/admin-page-header.tsx`
- Test: `tests/unit/admin-workbench.test.ts`

- [ ] 写静态与 DOM 失败断言，锁定冷白画布、浅色侧栏、轻边框、导航激活标记和页头层级。
- [ ] 运行 `npx vitest run tests/unit/admin-workbench.test.ts`，确认因旧令牌/结构缺失而失败。
- [ ] 实现浅色令牌、导航、顶栏和页头，保持折叠与移动抽屉行为。
- [ ] 重跑定向测试与 `npm run typecheck`，确认通过。

### Task 2: 提升仪表盘与运营信息层级

**Files:**
- Modify: `src/app/admin/page.tsx`
- Modify: `src/components/admin/sales-trend-chart.tsx`（仅在确有视觉不一致时）
- Test: `tests/unit/admin-workbench.test.ts`

- [ ] 增加统计卡、运营信号、卡片头和最近订单的展示断言并先失败。
- [ ] 调整统计卡标签/数字/辅助信息层级，统一运营信号与卡片间距，不改变 stats 数据。
- [ ] 重跑定向测试和现有 admin/dashboard 相关测试。

### Task 3: 统一表格、表单与状态组件表现

**Files:**
- Modify: `src/components/ui/table.tsx`、`src/components/ui/card.tsx`、`src/components/ui/badge.tsx`、`src/components/ui/button.tsx`（仅在需要时）
- Modify: `src/app/globals.css`（后台表格/表单补充规则）
- Test: `tests/unit/admin-workbench.test.ts`

- [ ] 增加表头、行高、数字对齐、徽章、焦点态与长文本断言并先失败。
- [ ] 实现紧凑表格、稳定操作列、清晰焦点和统一控件表现，不改变组件 API。
- [ ] 运行定向测试、类型检查与现有后台表单测试。

### Task 4: 响应式实拍、全量验证与 main 交付

**Files:**
- Update: `docs/screenshots/admin/*.png`（重新截取当前页面）
- Modify: `CHANGELOG.md`

- [ ] 构建并重启生产预览，截取仪表盘、商品、订单、支付渠道桌面与移动页面。
- [ ] 检查侧栏折叠、长文本、横向溢出、焦点态、控制台和 hydration 错误。
- [ ] 运行 `npm run verify`、完整集成、17 项 E2E、生产构建和相关 QA。
- [ ] 普通 PR 合并 main，确认 main CI 与远端页面。
