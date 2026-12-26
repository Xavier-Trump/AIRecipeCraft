<p align="center">
  <img src="web/src/images/dog.svg" width="84" height="84" alt="AIRecipeCraft 金毛墨镜标志">
</p>

<h1 align="center">AIRecipeCraft · 冰箱里有啥做啥</h1>

<p align="center"><b>用冰箱里的食材搭配一桌菜，选好菜单就知道还要买什么。</b></p>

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
  <a href="#功能介绍">功能介绍</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#模型接入">模型接入</a> ·
  <a href="#项目架构">项目架构</a> ·
  <a href="AIRecipeCraft-V2.0-PRD.md">产品文档</a> ·
  <a href="https://github.com/Xavier-Trump/AIRecipeCraft/tree/16615cd2c90ad542d3a78a336fe20fcf448e2b22">查看原版</a>
</p>

![AIRecipeCraft 厨房界面，番茄滑蛋和青椒炒蛋单做都够，合做还缺一个鸡蛋](assets/v2-kitchen.png)

## 功能介绍

冰箱里有 3 个鸡蛋。番茄滑蛋要 2 个，青椒炒蛋也要 2 个。两张菜谱卡片都显示“食材齐全”，一起加入本餐后，购物清单会提醒你再买 **1 个鸡蛋**。移除其中一道，鸡蛋就会从采购项里消失。

- **录入库存**　按分类挑选或一次粘贴多种食材，记录数量、单位、新鲜或冷冻等状态。常用搭配可以保存下来。
- **决定做什么**　按人数、菜系、口味、用时和难度生成候选菜，再按用时或缺料多少排序。点开菜谱查看每一步的火候和用量。
- **调整一整餐**　选好至少两道菜，在本餐清单里打开“整餐智能替换”。可填写饮食要求，先比较采购缺口、风味和步骤，再整批采纳或撤销。
- **带着清单买菜**　相同食材合并计算，能换算的单位自动换算。遇到“番茄 2 个”和“库存 300g”，可以手动核对，填写计划购买量、备注和购买状态，导出文本。
- **留住喜欢的做法**　收藏具体的配方版本，标记做过、打星、写心得。完整版支持浏览生成历史、导出备份和导入旧版记录。

## 快速开始

使用 Node.js 24 和 npm。先获取 V2 分支并安装前端依赖。

```bash
git clone --branch v2 https://github.com/Xavier-Trump/AIRecipeCraft.git
cd AIRecipeCraft
npm --prefix web ci
```

### 体验静态版

```bash
npm --prefix web run build
npm --prefix web run preview
```

打开终端显示的地址，选“下班快手菜”，点击“体验示例 · 试选两道菜”。还可以切到“冰箱清库存”，尝试用青菜替换汤里的白菜。静态版包含两组预置菜单，全部交互在浏览器完成，模型调用为零。发布到静态托管平台时上传 `web/dist/` 的内容，支持项目子路径。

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

浏览器本地保存库存、收藏、评价和本餐草稿。使用模型时，服务会发送库存、筛选条件与人数。替换请求还会发送参与的当前配方，整餐替换会附带填写的饮食要求。模型给出的时间和做法可供参考，实际采购缺口由浏览器重新计算。营养数据仅用于展示示例菜谱。

## 项目架构

```mermaid
flowchart LR
    UI[React 厨房界面] --> Calc[TypeScript 库存与采购计算]
    UI <--> Store[(浏览器本地记录)]
    Static[静态预置菜单] --> UI
    UI -->|本地完整版| Go[Go 接口与结果校验]
    Go --> Demo[本地演示数据]
    Go -->|按需调用| AI[DeepSeek Flash]
```

前端采用 React、TypeScript、Vite 和 Tailwind CSS，按钮组件沿用 shadcn/ui 的实现方式。Go 端使用标准库处理请求去重、限流、取消和结果校验。模型负责提出搭配，浏览器负责把整餐用量与库存逐项对照。[前端源码](web/src) · [后端源码](server) · [需求与架构图](AIRecipeCraft-V2.0-PRD.md)

## 项目沿革

2026 年 3 月，我用 HTML、CSS 和 JavaScript 写了自己的第一个 AI 项目。V2 把重点从生成单道菜扩展到安排一顿饭。`main` 与 `archive/v1-2026-03` 保留 3 月的版本，后续开发记录在 `v2`。[首次提交](https://github.com/Xavier-Trump/AIRecipeCraft/commit/a3006559ac951843271443a65f321a4c12fd11e5) · [原版归档](https://github.com/Xavier-Trump/AIRecipeCraft/tree/archive/v1-2026-03)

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
