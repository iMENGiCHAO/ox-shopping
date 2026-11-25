# Editorial UI 验收记录（2026-11-26）

> 分支 `editorial-luxury-ui`（基于 `b742e27`），按计划
> `docs/superpowers/plans/2026-11-24-editorial-luxury-ui.md` 与规范
> `docs/specs/2026-11-24-editorial-luxury-design.md` 执行。分支保持不合并、不推送。

## 1. 交付范围与提交

| 提交 | 内容 |
| --- | --- |
| `8d1164b` | feat(assets): 授权编辑影像与 manifest（AVIF/WebP 多尺寸 + `docs/ASSET_LICENSES.md`） |
| `90600d1` | docs: 设计规范与实施计划入库 |
| `45d158e` | feat(home): Editorial 首页 + shop 作用域令牌（data-editorial） |
| `e760ae6` | feat(catalog): PLP 商品数/集合说明 + PLP/PDP 标题衬线；词典卫生清理 |
| `0b35aae` | feat(admin): 后台散落页标题回归统一层级；Editorial 与后台隔离守卫 |
| `730c3b9` | docs: 本验收文档 + CHANGELOG/DESIGN 更新 + E2E DOM 断言与视觉基线有意更新 |
| `58ce803` | fix(home): 终审修复——首页唯一 h1（删 sr-only 重复，补单 h1 守卫） |
| `f4145e6` | fix(review): 终审修复——集合影像恢复旧裁定（bannerImage 不进首页、缺图中性块）、Hero 单列断点提到 1023px、清失活 Reveal 与孤儿令牌 |

## 2. 验证矩阵（全部在本分支实测）

| 检查 | 结果 |
| --- | --- |
| typecheck（tsc --noEmit） | ✅ 0 错误 |
| lint（eslint .） | ✅ 0 错误（15 条既有 warning，均为 no-location/naming 类既有项） |
| qa:static（hardcode/error-lang/links-static） | ✅ 通过 |
| 单元测试 | ✅ 38 文件 351/351（含新增 editorial-home、product-presentation、admin-presentation、editorial-assets；终审后删除失活 reveal 测试 6 例） |
| 集成测试 | ✅ 全绿（含 distribution/consent/upload-security/order-export 等业务回归） |
| E2E（Playwright，测试库 ecommerce_test） | ✅ 17/17（含视觉基线 6 页 + 业务回归） |
| 生产构建 | ✅ next build（standalone 输出）成功 |

## 3. 视觉基线有意更新（spec §10.3）

- **home.png**：整页由 Editorial 布局替换（7/5 Hero、双集合、Featured 8、品牌原则）。
- **plp.png**：新增 `plp-meta`（分类说明 + 真实商品数）与 h1 衬线排印。
- **search-overlay.png**：弹层背后的首页换成 Editorial 布局。
- **DOM 断言**：旧首页 `section.grid.grid-cols-2 > a` 已不存在，替换为
  `[data-testid='editorial-collections'] a.editorial-collection-card`（语义选择器）。
- 未更新 pdp.png/collections.png/cart-empty.png：PDP 仅 h1 字体变化，被 2% 像素容差吸收，基线未动。

## 4. 生产 standalone 验证（`.next` 构建，端口 3100）

- `/healthz` → `{"status":"ok","database":"ok","payment":"ok","mail":"ok"}`（paymentSource=mock，本地无真实渠道，属预期）。
- 首页 / PLP `/collections/ox-essentials-collection` / PDP `/products/ox-thermal-beanie` / 后台登录页全部 HTTP 200。
- 375 / 390 / 768 / 1280 / 1440 五视口 × 四页面共 **20 组**：横向溢出 0px、控制台错误 0、水合错误 0
  （截图与 summary.json 存于 SDD 工作区 `standalone-shots/`；错误数组按页快照——终审发现的按引用清空 bug 已修复并全量重测）。
- 本地预览说明：按应用自带的本地演示开关以 `REQUIRE_STRONG_SECRETS=false` 启动
  （跳过生产 SMTP 真实投递门禁），JWT/支付密钥均为临时随机值内联注入、未落盘。
  **生产部署必须保持 `REQUIRE_STRONG_SECRETS=true` 并配置真实 Resend/SMTP。**

## 5. 终审与修复（fresh-context reviewer，2026-11-26）

独立审查（imeng 线，deepseek-v4.1-flash，1871 行 diff 分 5 轮 + 12 轮证据实测）结论：
**0 Critical / 4 Important / 7 Minor，Ready to merge: With fixes**。全部 Important 已修复：

1. 双 h1（`58ce803`，与审查者发现一致，执行者自查先行）。
2. 验证脚本错误数组按引用清空（按页快照修复 + 20 视口全量重测）。
3. 集合影像优先级逆转旧裁定（恢复 cardImage→image，bannerImage 禁入首页，缺图中性块；`f4145e6`）。
4. 平板 768-1023px Hero 压缩（单列断点提到 1023px，768/1280 补入验证）。

Minor 全部裁定记录于 SDD 台账（复数形式、>100 商品计数、manifest 下载 URL、
TDD RED 痕迹、空 Featured 观感等，均为接受不改项；Reveal 死代码本次已清）。

## 6. 剩余外部验收项（不因 UI 结果视为完成）

1. 性能正式计量：移动节流下 LCP ≤2.5s、CLS ≤0.1（Hero 图已由资产测试锁定 ≤200KB、本地 AVIF，但未做正式 Lighthouse 计量）。
2. 真实 Stripe / SMTP / S3 / Redis / 灾备 / 法务与合规验收（spec §9 明确另列）。
3. 后台登录后的内部页面视觉走查（本验收仅覆盖后台登录页；内部页受鉴权保护，需运营账号）。
4. 独立设计走查对 375/390 截图的像素级复核（本验收以自动化溢出检测 + 基线对比代替人眼）。

## 7. 复现方式

```bash
# 生产 standalone（本地预览）
npm run build
REQUIRE_STRONG_SECRETS=false \
JWT_ACCESS_SECRET=$(openssl rand -base64 48) \
JWT_REFRESH_SECRET=$(openssl rand -base64 48) \
PAYMENT_CHANNEL_ENC_KEY=$(openssl rand -base64 48) \
SITE_NAME='Ox Shopping' \
DATABASE_URL='postgresql://postgres@127.0.0.1:5432/ecommerce_test?schema=public' \
npm run start -- -p 3100

# E2E（测试库）
DATABASE_URL='postgresql://postgres@127.0.0.1:5432/ecommerce_test?schema=public' npm run test:e2e
```
