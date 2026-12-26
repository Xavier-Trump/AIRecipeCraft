<p align="center">
  <img src="web/src/images/dog.svg" width="84" height="84" alt="AIRecipeCraft 金毛墨镜标志">
</p>

<h1 align="center">AIRecipeCraft · 冰箱里有啥做啥</h1>

<p align="center"><b>从冰箱里现有的食材出发，搭配一顿饭，把还要买的东西算清楚。</b></p>

<p align="center">
  <a href="web/package.json"><img alt="React 19" src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&amp;logo=react&amp;logoColor=white"></a>
  <a href="web/tsconfig.json"><img alt="TypeScript 6.0" src="https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&amp;logo=typescript&amp;logoColor=white"></a>
  <a href="web/vite.config.ts"><img alt="Vite 8" src="https://img.shields.io/badge/Vite-8-7754EB?style=flat-square&amp;logo=vite&amp;logoColor=white"></a>
  <a href="web/src/style.css"><img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind%20CSS-4-0891B2?style=flat-square&amp;logo=tailwindcss&amp;logoColor=white"></a>
  <a href="server/go.mod"><img alt="Go 1.25" src="https://img.shields.io/badge/Go-1.25-00ADD8?style=flat-square&amp;logo=go&amp;logoColor=white"></a>
  <a href="server/deepseek.go"><img alt="DeepSeek Flash" src="https://img.shields.io/badge/DeepSeek-Flash-4169E1?style=flat-square"></a>
  <a href="LICENSE"><img alt="License MIT" src="https://img.shields.io/badge/License-MIT-318357?style=flat-square"></a>
</p>

<p align="center">
  <a href="#从冰箱到餐桌">功能介绍</a> ·
  <a href="#整餐智能替换">整餐智能替换</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#模型接入">模型接入</a> ·
  <a href="#技术实现与取舍">项目架构</a> ·
  <a href="AIRecipeCraft-V2.0-PRD.md">产品文档</a> ·
  <a href="https://github.com/Xavier-Trump/AIRecipeCraft/tree/16615cd2c90ad542d3a78a336fe20fcf448e2b22">查看原版</a>
</p>

![AIRecipeCraft 厨房界面，番茄滑蛋和青椒炒蛋单做都够，合做还缺一个鸡蛋](assets/v2-kitchen.png)

## 项目缘起

**2026 年 3 月**，我用 HTML、CSS 和 JavaScript 在 Claude 的帮助下完成了自己的**第一个前端项目**。这是我第一次参加 vibecoding 比赛，同时也是我第一次接触到用 agent 直接自然语言沟通式开发。第一版支持录入食材、生成菜谱、查看步骤并收藏做法。

但在真实使用中，我发现了一个容易被忽略的盲区。假设冰箱里有 3 个鸡蛋，番茄滑蛋需要 2 个、青椒炒蛋也需要 2 个。单看每道菜都“凑得齐”，放进同一顿饭却还差 **1 个鸡蛋**。

同时由于我在初版开发时并未做代码文件分类分模块处理，所以一共只有三个文件（ index.html / script.js / style.css ）。这个确实显得挺臃肿的，而且我在开发的过程中也明显发现ai也不好维护，直接重构了一次发现出现了一堆 bug ，最后没办法只能搁置。

**2026 年 12 月**，GPT 6.3 真的太强了，圣诞节两次重置，我觉得我有充足的额度和余力来重新优化这个项目。这成了 v2 重构的起点，虽然这个玩意实际用途不大，但是毕竟作为我在 GitHub 发的第一个项目，我只能说感情还是有的。

在 Astra 大人的帮助下，我将产品**从“单道菜推荐”升级为“整餐统筹”**。选菜时实时核算库存余量，临时替换食材也能立刻看清对其他菜品和购物清单的连锁影响。

## 从冰箱到餐桌

- **厨房与库存管理**　在“我的厨房”中可按分类点选或批量录入食材，区分新鲜、冷冻、熟食等状态，记录用量与单位。常用调料可标为“家里常备”，高频采购项可存为组合。
- **多维筛选与响应式体验**　可以按人数、时长、菜系、口味和难度筛选，例如用 20 分钟准备两人晚餐。推荐卡片直接标出耗时、难度与缺料提示，点开可看火候、用量与分步做法。桌面端库存与推荐并排展示，移动端通过底部导航在“冰箱、推荐、本餐、食谱”间切换。
- **合并扣减与单位核对**　加入本餐后，系统先汇总多道菜的原料需求，再统一扣除库存。例如需要 0.5 kg 鸡肉，现有 200 g，则需补买 300 g。遇到“番茄 2 个”与“库存 300 g”这类跨单位情况，可以确认库存是否够用，或直接填写计划购买量。
- **购物清单与复盘留痕**　清单按类别分组，分别保存“计算缺口”与“计划购买量”，方便按包装规格调整。买菜时可以写下“选嫩一点的”等备注、勾选已买食材，或将清单导出为方便手机查看的文本。做完后可打星、写心得，收藏菜谱会保留当时的做法快照。

## 整餐智能替换

多道菜共享食材时，局部替换往往牵一发而动全身。例如想做白菜豆腐汤和香菇炒青菜，但冰箱没有白菜，只有 150 g 青菜。汤里用 120 g 青菜替代白菜，炒菜还要 80 g，合起来就缺 **50 g 青菜**。

在本地完整版中，选好至少两道菜，就可以在“本餐清单”发起整餐智能替换，并补充“少油、不吃辣”等偏好。系统将各道菜的当前配方、用餐人数与库存一并交由模型做全局权衡。比如冰箱里还有胡萝卜，就可以改用胡萝卜煮豆腐汤，把青菜留给香菇。

替换前先展示采购差额变化，以及每道菜的用量、风味与步骤调整。如果采纳建议会影响手动调整过的购买量、备注或勾选状态，系统会再次请用户确认。撤销最近一次整餐替换时，系统会恢复原配方，并按当前采购缺口找回对应的购物记录。

## 技术实现与取舍

- **前后端架构**　前端基于 React、TypeScript、Vite 与 Tailwind CSS，按钮组件沿用 shadcn/ui 的实现思路。后端采用 Go 标准库，统一处理模型调用、请求去重、限流、超时控制与结果校验。
- **职责边界与成本控制**　创意搭配交给 DeepSeek Flash。库存抵扣、单位换算、差额计算与撤销全部在本地完成。相同库存、人数与筛选条件下复用已缓存的完整结果，需要新灵感再换一批。整餐替换仅在用户确认后发起一次请求，先看建议再决定是否采纳。

```mermaid
flowchart LR
    UI[React 厨房界面] --> Calc[TypeScript 库存与采购计算]
    UI <--> Store[(浏览器本地记录)]
    Static[静态预置菜单] --> UI
    UI -->|本地完整版| Go[Go 接口与结果校验]
    Go --> Demo[本地演示数据]
    Go -->|按需调用| AI[DeepSeek Flash]
```

[前端源码](web/src) · [后端源码](server) · [需求与架构图](AIRecipeCraft-V2.0-PRD.md)

## 体验方式与数据管理

- **静态预览版**　内置两组示例菜单，打开即可体验选菜、库存核算、示例替换、评价与清单导出。可部署到静态托管平台，无需运行后端或消耗模型额度，适合作为作品集演示。
- **本地完整版**　支持免费使用预置菜谱，也可接入真实模型。库存、收藏、评价与草稿保存在当前浏览器中。调用模型时仅发送本次生成或替换所需的食材、条件与相关配方。用户还可以导出备份，将旧版菜谱、收藏与心得迁入新版本。

## 快速开始

使用 Node.js 24 和 npm。先克隆仓库并安装前端依赖。

```bash
git clone https://github.com/Xavier-Trump/AIRecipeCraft.git
cd AIRecipeCraft
npm --prefix web ci
```

### 体验静态版

```bash
npm --prefix web run build
npm --prefix web run preview
```

打开终端显示的地址，选“下班快手菜”，点击“体验示例 · 试选两道菜”。还可以切到“冰箱清库存”，尝试用青菜替换汤里的白菜。发布到静态托管平台时上传 `web/dist/` 的内容，支持项目子路径。

### 运行本地完整版

安装 Go 1.25 或更高版本，在仓库根目录打开两个终端。第一个终端运行 `go -C server run .`，第二个运行 `npm --prefix web run dev`。打开 Vite 显示的地址，默认使用免费的本地演示。Go 监听 `127.0.0.1:8080`，前端通过 Vite 代理调用生成接口。

## 模型接入

可在启动 Go 的终端中配置环境变量 `DEEPSEEK_API_KEY`。Windows 用户也可以在 PowerShell 7 中首次运行以下命令，按提示输入密钥，加密后保存在当前用户的本地应用数据目录。

```powershell
$configDir = Join-Path $env:LOCALAPPDATA 'AIRecipeCraft'
New-Item -ItemType Directory -Force -Path $configDir | Out-Null
Read-Host 'DeepSeek API Key' -AsSecureString | ConvertFrom-SecureString |
    Set-Content -LiteralPath (Join-Path $configDir 'deepseek.dpapi') -NoNewline
```

使用加密配置时，第一个终端的启动命令为 `pwsh -NoProfile -File server/start-local.ps1`。选择 DeepSeek 后点击“生成菜谱”，或在本餐清单确认整餐替换。DeepSeek 根据实际用量收费。[官方计价](https://api-docs.deepseek.com/zh-cn/quick_start/pricing)

| 操作 | 模型请求数 |
| --- | ---: |
| 本地演示、相同条件复用、排序、采纳、撤销、导出 | 0 |
| 新生成、换一批、手动重试 | 每次最多 1 次 |
| 确认另找替代、确认整餐智能替换 | 每次最多 1 次 |

Go 服务对模型请求设置滚动 60 秒 12 次、UTC 每日 30 次的上限，单次超时 60 秒。计数保存在进程内，重启会清零。已发出的请求即使取消也可能产生费用。

模型给出的时间和做法可供参考，实际采购缺口由浏览器重新计算。营养数据仅用于展示示例菜谱。

## 项目沿革

- **2026-03-06**　[首次提交应用代码](https://github.com/Xavier-Trump/AIRecipeCraft/commit/a3006559ac951843271443a65f321a4c12fd11e5)
- **v1 归档（截至 2026-03-12）**　原版保留在 `archive/v1-2026-03` 分支。[原版归档](https://github.com/Xavier-Trump/AIRecipeCraft/tree/16615cd2c90ad542d3a78a336fe20fcf448e2b22)
- **v2 重构**　我在 `v2` 分支用 React 和 Go 重构了应用，加入库存合并计算和整餐智能替换。新版已合入默认分支 `main`。[当前版本](https://github.com/Xavier-Trump/AIRecipeCraft/tree/main)

仓库根目录的 `index.html` 是旧版入口。需要迁移旧记录时，在保存数据的浏览器和原地址打开带导出按钮的旧版页面，导出 JSON，再到 V2 的“我的食谱 → 数据管理”导入。旧版配置模板为 `api.config.example.js`，复制到同目录的 `api.config.js` 后供旧版读取。

<details>
<summary>查看 2026 年 3 月原版界面</summary>

![原版食材需求](assets/screenshot1.png)
![原版烹饪步骤与营养分析](assets/screenshot2.png)
![原版智能替代](assets/screenshot3.png)

</details>

## 参与项目

欢迎提交改进建议或 Pull Request。报告问题时请附浏览器版本、复现步骤和已遮盖个人信息的截图。[反馈问题](https://github.com/Xavier-Trump/AIRecipeCraft/issues) · [GitHub Stars](https://github.com/Xavier-Trump/AIRecipeCraft/stargazers)

作者 Trump X. · [MIT License](LICENSE)
