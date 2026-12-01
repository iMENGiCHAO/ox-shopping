# Editorial Luxury 设计规范（2026-11-24）

> 状态：梦哥按用户“自己拿最佳方案”的授权选择路线 A，完成标杆研究后定稿。
> 目标：国际化高端电商体验，而不是通用 SaaS、老派模板或炫技展示页。

## 1. 意图与成功标准

用户要正式商业运营能力与顶级视觉体验。UI 必须让商品和品牌内容有高级感，同时提高浏览、理解、加购、结算与后台运营效率。

成功标准：
- 首屏 3 秒内知道卖什么、为何值得看、下一步去哪。
- 商品摄影而不是 OX 占位图成为视觉主角；首页有明确编辑节奏，不再 30 个商品无差别平铺。
- 375/390px 无重叠、裁切、横向溢出；桌面 1440px 有国际化排印与留白。
- 购物流程和全部业务回归不退化；可访问性、性能与素材授权均可验证。

## 2. 目标、非目标与反目标

### 目标
- 前台：首页、集合/商品列表、商品详情、购物车/结算的视觉与内容层级升级。
- 后台：保留现有 SaaS 操作逻辑，只统一间距、对比度、表格与状态表达。
- 建立可复用设计令牌、组件和真实授权影像清单。
- 以生产 standalone 验证桌面和移动端，而不只看开发模式。

### 非目标
- 不推翻 Next.js/App Router、Tailwind、shadcn/Radix 或现有业务组件边界。
- 不新增暗色主题、多品牌皮肤、AI 推荐、沉浸式全屏滚动或视频自动播放。
- 不为了风格增加未经后端支持的筛选、排序、Journal、忠诚度计划等伪功能。

### 反目标（不能做）
- 紫色渐变、玻璃拟态、bento 卡片、巨大圆角、重阴影、营销徽章堆叠。
- 把衬线字体用于数据表、按钮或小字段；把大标题做成夸张壁纸。
- 用“顶级”“奢侈”“环保”“手工”等无法证实的营销文案。
- 下载 Unsplash+ 或其他未明确商用授权的素材，或保留第三方品牌资产。

## 3. 路线评估

- **A．Editorial Luxury（选择）**：以摄影、排印、留白和编辑节奏为核心，重做首页内容层级，精修 PLP/PDP；后台只收敛。符合品牌与业务，投入可控。
- **B．仅换令牌和图片**：最快，但无法解决移动横幅、内容主次和商品发现效率，排除。
- **C．全屏沉浸/玻璃拟态/强动效**：视觉炫技但购物路径、性能、可访问性和维护成本更差，排除。

## 4. 设计令牌

### 色彩
- `--canvas`: #F7F6F2（页面暖白，不泛黄）
- `--paper`: #FFFFFF
- `--ink`: #111111
- `--ink-soft`: #6F6B64
- `--line`: #D8D4CC
- `--accent`: #8B5E34（古铜，只用于 eyebrow、关键小标签或焦点，不大面积铺色）
- 语义色保留 success/warning/destructive/info，禁止用颜色作为唯一状态信号。

### 字体
- 编辑标题：`ui-serif, Georgia, "Times New Roman", "Songti SC", "SimSun", serif`，400，紧凑负字距，仅用于 hero、页面标题和少量编辑文案。
- UI/正文/表格：`-apple-system, BlinkMacSystemFont, "Helvetica Neue", "PingFang SC", "Microsoft YaHei", Arial, sans-serif`，400-500。
- 不新增网络字体下载；无构建期第三方字体依赖。

### 表面与间距
- 0-2px 圆角；分隔用 1px hairline，不用卡片阴影。
- 按钮高 46-48px，移动点击目标至少 44px；黑色主按钮/透明描边按钮。
- 最大内容宽 1440px，桌面 12 列、24-48px gutter；移动 16px 页边距。
- 桌面 hero 7/5 非对称，移动单列自然文档流；大区块 80-120px 垂直间距，移动 48-64px。
- 图片比例按组件固定，避免 CLS；窄屏不强行桌面叠字，文案与图片分离。

## 5. 页面规范

### 首页
1. 静默黑色顶栏，品牌、购物袋、搜索和币种清晰，不堆分类。
2. 编辑式 Hero：一张主视觉 + 一张辅助图/分类入口，短 eyebrow、克制标题、一个主动作。
3. 两个 Collection 入口：桌面双图，移动自然纵向，禁止文字重叠与裁切。
4. Featured Products 首批最多 8 个，附“查看全部”，不再首屏 30 个无差别平铺。
5. 简短品牌原则/服务信息，不编造 Journal 或销售活动。
6. All Products 入口清晰，摄影、名称、价格、库存状态统一。

### PLP / 集合
- 标题、集合说明、真实商品数和统一网格；不新增无后端支持的控件。
- 商品卡图占主导，名称/价格/状态低干扰， hover 只做轻微缩放或换图。
- 图片规格一致、alt 可读、售罄/预售用文本+语义样式。

### PDP
- 桌面 7/5 图/信息，移动自然流；标题、价格、规格、库存、配送、加购顺序明确。
- 主图和缩略图切换保留 lightbox，键盘/触屏可用； sticky 仅桌面。
- 售后信息折叠但可发现，不塞入长营销内容。

### 购物车/结算与后台
- 用清晰表格/列表和分隔线强化金额、数量、运费与总额；按钮始终可触达。
- 错误、空态、加载、游客支付、COD 状态有明确反馈。
- 后台保持 SaaS 与中文界面；表格、抽屉、筛选、分页和批量操作不重构。
- 统一 8px 基础节奏、对比度、状态徽章和危险操作提示，不引入前台衬线。

## 6. 动效规范

- 页面/区块进入 400-600ms；按钮/链接 180-250ms；图片 hover 500-700ms、1.02-1.04。
- 首屏只有一个环境运动，不做常驻缩放、粒子、视差或自动轮播。
- 遵循 `prefers-reduced-motion`，不以动画遮挡内容或阻塞点击。

## 7. 影像与授权

- 本地保存 AVIF/WebP，按组件输出多尺寸；Hero priority，首屏以下 lazy。
- 优先 Unsplash 免费许可图片，逐张记录：作者、原页面、许可页面、下载 URL、SHA-256、用途。
- 许可依据：[Unsplash 官方商业使用说明](https://help.unsplash.com/en/articles/2612315-can-i-use-unsplash-images-for-personal-or-commercial-projects)。
- 候选只作为候选，落地前再次核验页面不是 Unsplash+：
  - https://unsplash.com/photos/two-t-shirts-black-and-light-green-with-cotton-stems-Uo7pif9YBxA
  - https://unsplash.com/photos/a-t-shirt-hanging-on-a-rack-in-a-skateboard-shop-y9anH_OhSBY
  - https://unsplash.com/photos/white-and-black-ceramic-mug-with-coffee-GBysETtVUIw
  - https://unsplash.com/photos/Q4FjRTrUzuw
- 禁止出售原图、暗示摄影作者为品牌背书，或使用带第三方商标的图片。

## 8. 性能与可访问性

- 正文对比度 ≥4.5:1，大字 ≥3:1；键盘路径、焦点、alt、表单标签和语义标题完整。
- 首屏资源有预算，避免大背景视频、网络字体和第三方脚本。
- 图片按视口尺寸加载，避免桌面原图直传移动端；防止布局偏移。

## 9. 验收

- 375/390/768/1280/1440 多视口截图；无重叠、裁切、横向溢出。
- 首页/PLP/PDP/购物车/结算/后台交互与既有 17 个 E2E 全通过。
- typecheck、lint、unit、integration、build、audit 通过。
- 独立设计审查、独立代码审查和生产 standalone 验收。
- 真实 Stripe/SMTP/S3/Redis/灾备/法务验收另列，不能用 UI 结果替代。

## 10. Builder check 裁定

1. **商品影像真实性**：Unsplash 只用于 Hero/Collection 编辑氛围位，不冒充具体 SKU 实物。商品卡仅使用与类型/颜色/展示语义匹配且明确标为“Collection editorial image”的图片；不匹配时保留现有商品资产，不改商品事实。生产上线仍要求商家自有实物摄影。
2. **首页数据来源**：两个 Collection 继续取 DB `homeSortOrder` 前两个；Featured 8 继续取当前 newest 排序前 8。Hero 文案使用分类名和通用品牌短句，不新增后台配置、不硬编码 slug、不虚构活动。
3. **视觉基线政策**：允许随有意改版更新 DOM 断言和截图基线，但必须独立审查；不通过删除断言、mask 或放宽阈值来制造通过。
4. **令牌作用域**：Editorial 令牌仅挂在 shop 根节点；`.admin-theme` 与后台 SaaS 结构保持，后台只做增量间距/对比度修正，避免全局替换导致割裂。
5. **性能默认值**：生产 standalone + 移动节流下 LCP ≤2.5s、CLS ≤0.1、Hero 单图目标 ≤200KB；以构建期 sharp 生成多尺寸 AVIF/WebP 与 manifest 验证。
