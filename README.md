# libersum-cli

<p align="center">
  <img src="https://img.shields.io/badge/LiberSum99-E84A5F?style=flat-square&labelColor=1A1A2E" alt="LiberSum99 Spider Red" />
  <img src="https://img.shields.io/badge/AI%20%26%20Tools-2B7FD8?style=flat-square&labelColor=FEFCF6" alt="Technology Blue" />
  <img src="https://img.shields.io/badge/Explore-F4D758?style=flat-square&labelColor=FEFCF6" alt="Chip Yellow" />
</p>

`libersum-cli` 是 LiberSum99 的个人 Agent 工具宝典安装脚手架。

它把内置 Skill 安装到 Codex、Claude Code 或 Pi 的全局 Skill 目录中。

> 🕸️ 🕷 · AI · 连接 · 探索

## 内置 Skill

| Skill | 用途 |
| --- | --- |
| `analyze-project-architecture` | 基于项目文档和代码，输出简洁的中文架构、技术栈、场景、核心链路和竞品分析。 |
| `libersum99-social-publishing` | 按 LiberSum99 品牌规范排版公众号原文、提炼小红书图文，交付图片与可修改 HTML。 |
| `prepare-pr-mr` | 创建 GitLab Draft MR，先 rebase 到指定目标分支，发布后由子 agent 审查本次改动。 |
| `roguelike-game-design` | 设计和比较轻量肉鸽游戏的循环、房间、路线、构筑、奖励和成长系统。 |
| `wechat-article-compliance-review` | 审核公众号文稿的导流、广告、版权、隐私和内容风险，并输出发布前报告。 |

Skill 源文件已随 CLI 发布包内置，使用者不需要先准备 `~/.codex/skills/`。

## 使用

交互安装：

```bash
npx libersum-cli
```

按向导选择 Skill 和 Agent，多选时使用 Space，使用 Enter 确认。
Skill 默认不选，完成选择后会先显示安装预览，提交确认后才执行安装。

直接安装：

```bash
npx libersum-cli skill install \
  --skill analyze-project-architecture \
  --agent codex \
  --yes
```

可重复传入 `--skill` 和 `--agent` 安装多个 Skill 或 Agent：

```bash
npx libersum-cli skill install \
  --skill analyze-project-architecture \
  --skill prepare-pr-mr \
  --skill roguelike-game-design \
  --agent codex \
  --agent claude-code \
  --agent pi \
  --yes \
  --format json
```

默认使用 symlink，也可以使用 `--copy`；执行前可用 `--dry-run` 预览安装计划。

支持的全局目录：

- Codex：`~/.codex/skills/`
- Claude Code：`~/.claude/skills/`
- Pi：`~/.pi/agent/skills/`

## 其他功能

也可以从本地目录或 GitHub 仓库安装外部 Skill：

```bash
npx libersum-cli skill install ./my-skills \
  --skill my-skill \
  --agent codex \
  --yes
```

查看 Agent 和本地安装状态：

```bash
npx libersum-cli agent list
npx libersum-cli doctor
```

## 跨设备同步个人 Skill

同步使用独立的私有 GitHub 仓库。请使用可信的来源。默认按清单复制文件，无需管理员权限或软链接，不执行 Skill 中的脚本。需要 Git，通过仓库名克隆和推送时还需要已登录的 GitHub CLI。

```sh
# 在本地目录保存指定 Skill，重复 --skill 加入更多已检查过的名称
libersum-cli skill export ./my-profile --skill my-skill
# 在新设备恢复私有仓库。也可以传入本地目录
libersum-cli skill restore owner/my-profile --agent codex
# 更新清单和安装文件
libersum-cli skill pull owner/my-profile --agent codex
# 预览和推送已管理项目
libersum-cli skill push owner/my-profile
libersum-cli skill push owner/my-profile --yes
```

- 首次导出前，在空目录运行 `skill export` 可以查看候选名称。导出只写本地快照，首次提交前请自行检查并推送到私有仓库的 main 分支。建议将 `* -text` 写入仓库根目录的 .gitattributes，避免 Git 更改换行符后校验失败。
- 不指定目录时使用当前目录。使用 owner/repo 时，首次克隆到 ~/.libersum-cli/profiles/owner/repo，之后使用相同的参数访问。restore 读取当前快照，pull 会先做 Git 快进更新。
- 默认恢复原有分布。可选 shared、codex（包括 shared）、claude-code 或 pi。使用 --dry-run 预览本地导出和恢复。已管理文件更新时保留备份，校验失败或本地冲突会停止安装。
- skills.json 记录安装位置和已知来源，skills.lock.json 锁定每个目录的内容。主副本和有差异的副本分别存放在 skills/ 和 variants/。本机 ~/.libersum-cli/sync-state.json 仅记录安装位置和校验值。
- 新名称需显式 --skill 加入。同步前请检查新增内容和敏感信息，内置检查不能识别全部秘密。缺失目录不会触发远端删除。push --yes 仅允许工作区干净且本地与远端 main 一致的私有仓库。

## 本地开发

```bash
pnpm install
pnpm dev
pnpm check
```

## 个人品牌自媒体排版

新增内置 Skill：`libersum99-social-publishing`。源码位于
[`skills/libersum99-social-publishing`](skills/libersum99-social-publishing/SKILL.md)。
它独立携带品牌规范、头像与 SVG、两个场景模板以及准备和导出脚本；不依赖原 design-system 仓库。

从当前本地构建安装：

```bash
pnpm build
node dist/cli.js skill install --skill libersum99-social-publishing --agent codex --yes
```

也可选择 `--agent claude-code` 或 `--agent pi`；实际排版需要对应 Agent 的文件与浏览器能力。
npm 版本 0.1.3 起内置此 Skill，可将上面的 `node dist/cli.js` 换成 `npx libersum-cli@latest`。

## 公众号文章规范审核

`wechat-article-compliance-review` 用于在发布前审核既有公众号文稿中的诱导互动、链接跳转、广告、版权、隐私和 AI 标识风险。它只输出报告，不修改原稿，也不操作公众号后台。

```bash
npx libersum-cli@latest skill install \
  --skill wechat-article-compliance-review \
  --agent codex \
  --yes
```

使用示例：

> 使用 $wechat-article-compliance-review 审核下面这篇公众号文稿，给出发布结论和逐条风险报告。

该 Skill 会区分可由文稿判断的风险与必须在公众号后台、手机预览、链接落地页或行业资质中继续核验的事项。它不构成法律意见。

使用示例：

> 使用 $libersum99-social-publishing，把这篇 Markdown 排成公众号文章，并提炼成小红书图文。公众号保留原文，直接交付发布材料。

公众号默认保留原文，小红书允许提炼但保留事实与限定。未提供配图时以文字和品牌素材完成设计；默认不搜图、不生成图片、不操作账号发布。

准备脚本使用 Python 3 标准库；导出脚本使用 Node.js、Playwright 与 Chrome，可通过 `BROWSER_EXECUTABLE` 使用其他 Chromium。
这些是使用排版 Skill 时的依赖，不是 CLI 安装依赖。生成内容不使用 CDN，跨电脑使用系统字体可能导致换行差异，需要重新检查。
公众号本地预览与图片内嵌不代表平台粘贴验证通过。

浏览器导出回归测试（环境已有 Playwright 和 Chrome 时）：

```bash
node --test tests/social-render.test.cjs
```
