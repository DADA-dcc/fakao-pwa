# 第三方组件与许可声明 · THIRD_PARTY_NOTICES

> 本文件列出「法考智练（法考刷题助手 Pro）」中使用或参考的第三方作品、其许可协议与版权归属。
> 本项目自身代码见 [README](README.md)；题库与内容的权利声明见 [sources/](sources/index.html)（应用内「侵权声明」入口）。
> 最近核对：**2026-12-05**（逐项比对仓库实际文件，未列入未实际使用的组件）。

---

## 一、运行时依赖（随应用分发）

### 1. three.js r128

| 项 | 内容 |
|---|---|
| 文件 | `vendor/three.r128.min.js`（603,445 B） |
| 版本 | r128（源码内 `const e="128"`；文件头 `Copyright 2010-2021`） |
| 版权 | Copyright © 2010-2021 **Three.js Authors** |
| 许可 | **MIT License**（文件头已带 `SPDX-License-Identifier: MIT`） |
| 用途 | `cover.html` 开屏 3D 封面（正义天平 + 法槌模型渲染） |
| 加载条件 | **仅封面页加载**；主应用 `index.html` 不加载 three.js，WebGL 不可用时封面自动降级为 CSS 渐变 |
| 项目地址 | https://github.com/mrdoob/three.js |

原始许可头（保留在文件第 1-5 行）：

```
/**
 * @license
 * Copyright 2010-2021 Three.js Authors
 * SPDX-License-Identifier: MIT
 */
```

### 2. GLTFLoader（three.js examples）

| 项 | 内容 |
|---|---|
| 文件 | `vendor/GLTFLoader.js`（100,179 B，3,629 行） |
| 版本 | 对应 three.js **r128** 的 examples 版本 |
| 版权 | Copyright © 2010-2021 **Three.js Authors** |
| 许可 | **MIT License**（与 three.js 主库同许可） |
| 用途 | 加载 `assets/models/legal.glb`（自建模型，见第四节） |
| 项目地址 | https://github.com/mrdoob/three.js/tree/r128/examples/jsm/loaders |

> ⚠️ **说明**：该文件为 three.js r128 的**原样副本**，上游 examples 目录中的文件本身不带许可头（MIT 声明统一写在 three.js 仓库根目录的 LICENSE 中）。此处按上游 MIT 许可使用，特此声明归属。

### 3. Tailwind CSS（构建时生成，非运行时依赖）

| 项 | 内容 |
|---|---|
| 产物 | `assets/app.bundle.5157161e.css`（135,191 B）中内联的实用类 |
| 版本 | 构建期生成（CSS 内注释含 `tailwind.build.css` / `tailwind.conservative.css` 标记） |
| 版权 | Copyright © Tailwind Labs, Inc. |
| 许可 | **MIT License** |
| 用途 | 界面样式。**已编译为静态 CSS 内联进产物**：仓库无 `tailwind.config.*`、无 `package.json` 依赖、无 CDN 运行时，页面不加载 Tailwind JS |
| 项目地址 | https://github.com/tailwindlabs/tailwindcss |

---

## 二、设计参考（移植的代码片段）

### 4. Motion Prompt #095 · Animated Gradient

| 项 | 内容 |
|---|---|
| 版权 | Copyright © 2026 **Shohei Ohtaki** |
| 许可 | **MIT License** |
| 用途 | 开屏封面与首页 Hero 的**动画渐变背景**（移植其渐变流动实现，配色改为酒红 + 金） |
| 归属标注位置 | `index.html` 第 40/54/186/840/841 行注释与页面可见署名 `.sc-credit`；`cover.html` 第 41/301/308-310 行 |
| 项目地址 | https://github.com/showheyohtaki/motion-prompt |

页面中保留了可见署名：`Motion Prompt #095 · MIT License (c) 2026 Shohei Ohtaki`。

---

## 三、数据来源（非代码，按许可使用）

### 5. DISC-LawLLM 主观题评测集

| 项 | 内容 |
|---|---|
| 许可 | **Apache License 2.0** |
| 用途 | `case_library.json` 中 **8 条**案例（共 48 条）取自该公开数据集，条目内 `source` 字段已逐条标注 |
| 明细 | 6 条标注「DISC-LawLLM 主观题评测集」；2 条标注「DISC-LawLLM 主观题评测集 · 中国裁判文书网」 |
| 项目地址 | https://github.com/FudanDISC/DISC-LawLLM |

其余 **40 条**为 AI 生成的**虚构模拟裁判案例**（`ai_generated: true`），用于教学演示，与任何真实案件无关，条目内已明确标注。

---

## 四、本项目自建（非第三方，仅作区分）

| 资产 | 说明 |
|---|---|
| `assets/models/legal.glb`（425,748 B） | **自制**：正义天平 + 法槌低多边形模型，由本地 Blender 无头脚本生成（建模脚本因仓库瘦身已移出公开仓库，见 `.gitignore` 第 54 行 `scripts/blender/`）。非第三方素材。 |
| `assets/countdown.js`、`assets/wrongposter.js` | 自制原生实现（倒计时、错题海报 Canvas 导出） |
| 三段式结构化解析、知识点库、题库整理 | 自制/原创整理，权利声明见 [sources/](sources/index.html) |

---

## 五、未使用的第三方（明确声明，避免误判）

以下常见组件**本项目未使用**，特此说明以便评审核对：

- **无前端框架**：无 React / Vue / Svelte / Angular
- **无 CDN 运行时**：three.js 与 GLTFLoader 均为本地 `vendor/` 副本，不从 CDN 拉取
- **无 Tailwind 运行时**：仅编译后的静态 CSS，不加载 Tailwind CDN 脚本
- **无字体文件**：仓库无 `.woff/.woff2/.ttf/.otf`，CSS 无 `@font-face`，全部使用系统字体
- **无图标库**：图标为手写内联 SVG
- **无统计 SDK**：仅 Cloudflare 平台自动注入的 `cloudflareinsights`（平台侧行为，非项目代码引入）

---

## 六、MIT / Apache-2.0 许可全文

### MIT License（适用于第 1、2、3、4 项）

```
MIT License

Copyright (c) Three.js Authors
Copyright (c) Tailwind Labs, Inc.
Copyright (c) 2026 Shohei Ohtaki

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Apache License 2.0（适用于第 5 项 DISC-LawLLM 数据）

该数据集按 Apache License 2.0 分发，全文见：
https://www.apache.org/licenses/LICENSE-2.0

使用要点：保留版权与许可声明；如修改文件需注明；不提供担保。本项目**仅在 `case_library.json` 中以数据条目形式引用 8 条案例，未修改原始数据内容**，并在每条 `source` 字段标注来源。

---

## 七、权利通知与下架通道

**如权利人认为本项目使用其作品的方式侵犯了其权利，请联系我们，我们承诺在收到有效通知后 24 小时内下架或删除相关内容，不要求先行证明损失、不设任何前置条件。**

- **GitHub Issues**：https://github.com/DADA-dcc/fakao-pwa/issues （推荐，可留痕）
- **邮箱**：`3325893369@qq.com`

通知中请说明：① 权利人名号与权利凭证；② 被指侵权内容的具体位置（文件路径、题号或 URL）；③ 联系方式。

完整的内容权利声明（题库来源、免责声明）见应用内「侵权声明」入口，或访问 https://xs06.de5.net/sources/

---

<sub>本文件随依赖变更同步更新。最近核对：2026-12-05 · 逐项比对 `vendor/`、`assets/`、`case_library.json`、`sw.js` 实际内容。</sub>
