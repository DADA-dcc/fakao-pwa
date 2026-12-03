# vrt/ — 法考 PWA 本地视觉回归

用 Playwright 的 `toHaveScreenshot()` 对 4 个静态页 × 2 个视口做逐像素比对：
与已批准基线一致 → 通过；有视觉变化 → 失败并产出 diff 图。

**独立工程**：自带 `package.json` 与依赖，仓库根目录没有 `package.json`，不影响 GitHub Pages / Cloudflare Pages 的构建链。

---

## 快速开始

```bash
cd vrt
npm ci                  # 或 npm install
npx playwright install  # 装驱动依赖（不需要下载 Chromium：用系统 Edge/Chrome）
npm run vrt             # 与基线比对
```

首次还没有基线时：

```bash
npm run vrt:update      # 用当前页面生成/更新全部基线
```

看报告：

```bash
npm run vrt:report      # 打印 HTML 报告的绝对路径
```

## 三个命令

| 命令 | 等价于 | 语义 |
| --- | --- | --- |
| `npm run vrt` | `playwright test` | 与基线比对。有差异 → 退出码非 0 |
| `npm run vrt:update` | `playwright test --update-snapshots` | 用当前页面重建基线（提交前要人眼 review diff） |
| `npm run vrt:report` | `node report-path.mjs` | 打印 `report/html/index.html` 的绝对路径与生成时间 |

> `vrt` / `vrt:update` 前面串了 `node preflight.mjs`：依赖没装时直接退出并打印该跑哪两条命令，而不是抛 `error: unknown command 'test'`。

## 覆盖范围

4 个页面 × 2 个视口 = 8 张基线。

| 页面 | URL | 基线文件 |
| --- | --- | --- |
| 首页 | `/` | `baselines/index-mobile.png`、`baselines/index-desktop.png` |
| 封面 | `/cover.html` | `baselines/cover-mobile.png`、`baselines/cover-desktop.png` |
| 隐私政策 | `/privacy/` | `baselines/privacy-mobile.png`、`baselines/privacy-desktop.png` |
| 404 | `/404.html` | `baselines/404-mobile.png`、`baselines/404-desktop.png` |

视口：`mobile` = 390×844（含 touch / isMobile）、`desktop` = 1440×900，`deviceScaleFactor` 固定为 1。

## 目录结构

```
vrt/
├── package.json           # devDependencies: @playwright/test；scripts: vrt / vrt:update / vrt:report
├── playwright.config.mjs  # projects: mobile + desktop；webServer 起 serve.mjs
├── serve.mjs              # 零依赖 node http 静态服务器，托管仓库根目录，端口 8099
├── preflight.mjs          # 跑测试前检查依赖，缺依赖时打印「先安装」提示
├── report-path.mjs        # npm run vrt:report 的实现
├── tests/visual.spec.mjs  # 4 页 × 2 视口
├── baselines/             # 基线 PNG（纳入 git）
└── report/                # 报告与失败产物（git 忽略）
    ├── html/              # HTML 报告
    └── artifacts/         # 失败时的 expected / actual / diff 三张 PNG
```

## 静态服务器 `serve.mjs`

零依赖（只用 node 内置 `http`/`fs`），托管**仓库根目录**（不是 `vrt/`），端口 8099。

- 目录请求补 `index.html`：`/privacy/` → `privacy/index.html`
- 存在的文件一律 200（含 `/404.html` 本身），保证 `webServer.url` 探活通过
- **不存在的路径 → 404 状态码 + `404.html` 的内容**
- MIME 覆盖 `.html/.js/.mjs/.css/.json/.webmanifest/.txt/.xml/.svg/.png/.jpg/.webp/.avif/.gif/.ico/.woff2/.woff/.ttf/.otf/.wasm/.glb/.gltf/.mp4/.webm/.mp3/.wav/.pdf/.zip`
- 只读、不做目录列表、禁止 `..` 越界到仓库根目录之外
- `Cache-Control: no-store`，避免任何缓存层干扰截图

可用环境变量覆盖：`VRT_PORT`、`VRT_HOST`。

## 稳定性措施（为什么基线不会抖）

| 措施 | 作用 |
| --- | --- |
| `page.emulateMedia({ reducedMotion: 'reduce' })` | 让 `cover.html` / 首页的渐变、3D 走站点自带的静态分支 |
| 注入 CSS `*{animation:none!important;transition:none!important;caret-color:transparent!important}` | 关掉所有动画、过渡、光标闪烁 |
| 等 `#splashCover` 从 DOM 移除 | 首页有 3 秒自动淡出的开屏遮罩，不等就会拍到遮罩而不是首页 |
| 等 `html.fk-booting` 摘除 | 站点首屏渲染完成前用该类隐藏 `main`，不等待会拍到空白 |
| `waitUntil: 'networkidle'`（15s） | 正常路径；超时降级 `domcontentloaded` + 1.5s，**不因此失败** |
| 固定时钟 `2026-01-15T10:00:00+08:00` | 倒计时/日期文案依赖 `Date.now()`，冻结后跨天、跨次运行都一致 |
| `mask` 遮罩动态区 | 见下节 `MASK_SELECTORS` |
| `maxDiffPixelRatio: 0.01` + `threshold: 0.2` | 抗字体抗锯齿噪声；实测把 ratio 压到 0 时 8 个用例仍全过，说明 1% 有充足余量 |
| `serviceWorkers: 'block'` | 站点注册了 SW，挡掉避免缓存层让截图不可复现 |

### 遮罩选择器

集中在 `tests/visual.spec.mjs` 的 `MASK_SELECTORS`，改一处即可：

```js
const MASK_SELECTORS = [
  '#heroCountdown', '.hero-countdown',   // 首页倒计时
  '#countdown', '.countdown', '#cdDays', // cover.html 倒计时
  '.question-count',                     // 题库题数（预留）
  '[data-vrt-mask]',                     // 显式标记位：给任意元素加这个属性即可遮挡
];
```

选择器没有匹配到元素时 Playwright 不会报错，所以可以放心留着。**新增动态区域时，优先给元素加 `data-vrt-mask` 属性，而不是改测试代码。**

### 关于 `404.html` 的特殊处理

`404.html` 自带 `<meta http-equiv="refresh" content="0; url=/">` 和内联 `location.replace('/')`，真实访问会 0 秒跳回首页，视觉回归根本拍不到它。

`serve.mjs` 对 `404.html` 的响应额外加一个 `Content-Security-Policy: sandbox allow-same-origin` 头：渲染和 CSS 完全不变，但浏览器会拒绝执行 meta refresh 与内联脚本，于是该页能停在原地被截图。**站点文件一个字节都没改**，这只影响 vrt 自己的静态服务器。

## 浏览器

用**系统浏览器**，不下载 Chromium（省 ~150MB）：

- 默认 `channel: 'msedge'`（Windows 下自动探测 `Program Files (x86)\Microsoft\Edge\Application\msedge.exe` 等路径）
- Edge 不在时自动退回 `chrome`
- 手动指定：`VRT_CHANNEL=chrome npm run vrt`

`npx playwright install` 仍然要执行一次，用于装驱动依赖（Firefox/WebKit 会顺带下载，不影响本工程使用）。

## 常见场景

**改完页面，确认有没有跑偏**

```bash
npm run vrt            # exit 0 = 没跑偏
```

**确认是有意的改版，接受新样子**

```bash
npm run vrt:update
npm run vrt:report     # 打开报告人眼 review 一遍再提交
```

**只想看某个页面 / 某个视口**

```bash
npx playwright test -g "cover"                # 只跑 cover
npx playwright test --project=mobile          # 只跑移动视口
npx playwright test --project=desktop -g "index"
```

**端口被占**

`reuseExistingServer: true` 会复用已经在 8099 上跑的服务。要换端口：

```bash
VRT_PORT=8100 VRT_BASE_URL=http://127.0.0.1:8100 npx playwright test
```

**单独起静态服务器调试**

```bash
node serve.mjs          # http://127.0.0.1:8099/
```

## 失败时看什么

失败后产物落 `report/`：

```
report/
├── html/index.html                                  # HTML 报告（含并排对比图）
└── artifacts/visual-<用例名>-<视口>/
    ├── <page>-expected.png                          # 基线
    ├── <page>-actual.png                            # 本次实际
    └── <page>-diff.png                              # 差异高亮
```

`npm run vrt:report` 会打印 HTML 报告的绝对路径。

## 纳入版本管理

- **要提交**：`baselines/`、`package.json`、`package-lock.json`、`playwright.config.mjs`、`serve.mjs`、`report-path.mjs`、`tests/`、`README.md`
- **不提交**（已在 `vrt/.gitignore`）：`node_modules/`、`report/`、`test-results/`

## 不做什么

- 不测交互流程（点击、作答、进度），只做静态首屏视觉快照
- 不做跨浏览器矩阵，只走 Edge/Chrome 一条线
- 不接入外部 SaaS（VisualCI 等需账号/额度的服务）
- 不改站点任何既有文件（`index.html`、`cover.html`、`privacy/index.html`、`404.html`、`sw.js` …）
