# AGENTS.md

本文件为 Codex（Codex.ai/code）在本仓库中工作时提供指引。

## 项目简介

`@yc_yzkj/scenario-test` 是一个可复用的 HTTP 场景测试库。它提供声明式 DSL 来描述 HTTP 场景（变量、提取、断言、条件、重试），并附带浏览器工作台和一个 Node.js CLI，二者运行同一套场景。消费方通常**不经 npm 集成**：Skill 只携带文本规则与脚本，运行时按版本落在用户级 `~/.scenario-test/runtime/<版本>/`，由 Skill 首次使用时按需下载或由安装脚本预装；**构建产物不入库**，发版时由 CI 打包成 GitHub Release 资产。

本仓库的注释、文档和用户可见消息大多使用**中文**。编写代码注释或 CLI/UI 文案时请保持一致。

## 常用命令

构建链与运行时消费均要求 Node.js 22+（Tailwind CSS 4 的 oxide 需要 20+，运行时下限已统一到 22：Node 18/20 均已 EOL）。

```bash
npm run build          # 重建 dist/ 与生成文件（esbuild + generate-dts + tailwind v4）
npm run build:runtime  # 把 dist/ 打成发布包 release/*.tar.gz + .sha256（发版与内网分发用）
npm run verify:release # 按真实下载路径自检发布包（CI 与发版前必跑）
npm run dev            # 监听 src/，自动重建 dist/，并在 http://127.0.0.1:4300/ 提供示例页面
npm test               # 单元/集成测试（node --test tests/*.test.js，与 test:unit 等价）
npm run test:browser   # Playwright 浏览器测试（tests/browser.test.mjs）
npm run test:ui-style  # 工作台视觉回归（Playwright）
npm run test:e2e       # 确定性发布消费链：真实执行安装脚本 + 初始化工程 run（tests/e2e/）
npm run test:all       # unit + browser + ui-style
npm run test:mutation  # 有界变异验证（50 个变异体；CI 用 --shard i/3 分 3 片并行）
npm run lint           # ESLint 静态检查（只查缺陷类规则，不查格式；CI 与 check 的第一道）
npm run check          # npm run lint && build && test:unit && test:browser
npm run check:all      # check + ui-style + e2e + 行尾审计
npm run check:eol      # 行尾审计：检测索引/工作区 CRLF 幻影改动（只读）
```

行尾策略由 `.gitattributes` 统一：文本文件一律 LF 入库与检出，`*.ps1` 保留 CRLF，图片/字体按二进制。
构建产物（`dist/`、`src/**/*.generated.js`、`skills/**/runtime/`、`release/`）全部不入库，因此不需要生成物行尾规则。
若 `git status` 显示 M 而 `git diff` 为空，先跑 `npm run check:eol`，
按提示用 `git checkout -- <路径>`（工作区漂移）或 `git add --renormalize .`（索引漂移）修复。

测试使用 Node 内置的 `node:test` 运行器，从 `src/`（源码，而非 `dist/`）导入。运行单个文件或单个用例：

```bash
npm test -- tests/engine.test.js              # 自动确保产物就绪后再跑
node --test tests/engine.test.js              # 已构建过时可直接跑
node --test --test-name-pattern="默认失败停止" tests/engine.test.js
```

公开 CLI 为 `dist/scenario-test-cli.cjs`（由 `src/cli.js` 构建）。子命令：`run`、`serve`、`init`、`capabilities`、`doctor`、`import`（HAR/curl 导入场景草稿）。选项见 `--help`。

## 隔离验证环境（192.168.1.214）

Docker 相关的验证**不在 Windows 工作机执行**（本机没有 Docker daemon）：`tests/skill-e2e/` 的接入-执行冒烟、`tests/fixtures/scenario-design/` 的场景设计 A/B 都在 192.168.1.214 上跑。本机只跑 `npm test`、`npm run build`、`npm run check:eol`。

```bash
ssh root@192.168.1.214
```

| 项 | 值 |
| --- | --- |
| 系统 | CentOS 7 x86_64，Docker 25.0.3，Node v22.14.0 |
| 仓库 | `/root/git/scenario-test`（**可能滞后于 master**，先 `git pull` 或重新 clone） |
| pi | 预建镜像 `scenario-test-pi:1.4.0-node22`，pi 1.4.0；`ENTRYPOINT` 为 `pi`、默认 `USER` 为 uid 10001 的 `pi`，跑脚本时需 `--entrypoint bash --user root -e HOME=/root`，否则读不到 `/root/.pi/agent` |
| 模型 | `deepseek-v4.1-flash`，凭据在 `~/.pi/agent/{auth,models}.json`；该机只认证了 `new-api`，pi 调用要写 `--model new-api/deepseek-v4.1-flash`，否则报同名模型歧义 |
| 凭据 | 只存在于 214，**不要复制进仓库或提交** |

场景设计 A/B（issue #107）：

```bash
cd /root/git/scenario-test && git pull && npm ci && npm run build
PI_IMAGE=scenario-test-pi:1.4.0-node22 bash tests/fixtures/scenario-design/run-ab.sh --tag current-1
node tests/fixtures/scenario-design/summarize.mjs tests/fixtures/scenario-design/artifacts
```

对比旧版 Skill 时用 `SKILL_DIR` 指向对应 tag 的 `skills/scenario-test`，并用 `--tag baseline-N` 命名，`summarize.mjs` 按 `-` 前的前缀分组。单轮结果不作为结论，至少各 6 轮看分布。

## 合并闸门（merge gate）

`.github/workflows/merge-gate.yml` 是**只读建议版**：只分类、只校验、只写 Step Summary，没有写权限，不写标签、不发评论、不合并。

`.github/workflows/auto-merge.yml` 是**可信上下文的纯文档自动合并**：用 `pull_request_target` 运行 master 上的这份定义，PR 改不了它；只 checkout base（`base.sha`），绝不 checkout PR head、绝不执行 PR 内脚本；分类、对账、检查判定一律用 base 的 `scripts/ci/*`。

- **merge gate 不得从 PR head 执行写操作；合并只能来自受信任上下文或人。** `pull_request` 运行的是 PR 自带的 workflow 定义，仓库默认 workflow 权限是 `write`，任何改 `.github/workflows/**` 的 PR 都能让 runner 带着写权限执行自己的步骤。
- **以下 PR 永不自动合并**：涉及 `.github/**`、`scripts/ci/**`、任意 `AGENTS.md` / `CLAUDE.md`，以及改分支保护或仓库设置的 PR；它们一律人工合并，不适用任何"低风险"豁免。
- 分类口径只有两种低风险：`docs/**/*.md` 与仓库根目录的 `*.md`。**任意层级**的 `AGENTS.md` / `CLAUDE.md` 都是 agent 指令，一律排除（`docs/AGENTS.md`、`docs/sub/CLAUDE.md` 同样不算文档）。`skills/**`、`tests/**`、`examples/**`、`src/**` 下的 Markdown 是指令、评测输入或契约的一部分，也不算文档。
- **自动合并前置条件**：`docs/**/*.md` 与根 `*.md` 在 head tree 中必须是普通文件（`100644`/`100755`）；symlink（`120000`）、gitlink（`160000`）、tree `truncated=true` 或路径不在 tree 中一律不合并。8 项必需检查同名全部 `completed/success`、`app.slug=github-actions`、workflow 为 `.github/workflows/ci.yml`；`mergeStateStatus=clean`；合并前 head SHA 未变；命令为 `gh pr merge --squash --delete-branch --match-head-commit <SHA>`。
- `bash scripts/ci/assert-readonly-gate.sh` 与 `bash scripts/ci/assert-auto-merge-guards.sh` 是防回归断言（各自的 `.test.sh` 用变异副本证明它真会失败），不是安全边界：真正的边界是 merge-gate 只持有 read 权限、auto-merge 只运行 base 代码，以及人工复审。
- `GITHUB_TOKEN` 的合并不会触发 master 的 push workflow（GitHub 不递归触发 Actions）：自动合并后 master 上的 push CI 不会因这次合并而跑。
- 纯文档 PR 被 `ci.yml` 的 `paths-ignore` 跳过、不产生必需检查，闸门 5 分钟内即失败并注明"需要 #181"，不空转等 30 分钟。

## 架构

核心思想：**`src/contract.js` 是 DSL 的唯一事实来源。** 它声明操作符列表、断言元键、`when`/`extract` 来源、保留变量、`generatedVars` 类型、globals 类型、config/scenario/scenario-step 键列表以及 CLI 选项。所有对外投射 DSL 的模块都从 `contract` 读取——`capabilities.js` → `dist/scenario-test-capabilities.json` 与 `capabilities` 命令；`scripts/generate-dts.mjs` → `dist/scenario-test.d.ts`；`init-templates.js` → AI 提示词 / 模式 / 项目 README；`doctor.js` → 其 DSL 检查。**切勿手写任何操作符/键列表的第二份副本**——构建与测试会校验一致性（`tests/contract.test.js`、`tests/dts.test.js`）。契约一经发布即不可变；新增能力时递增 `contractVersion` 并保留旧字段。

运行时分层：

- **`core.js`** — 与环境无关的纯函数：`{{vars.*}}` 模板解析（`resolve`/`resolveString`/`evalExpression`）、断言（`evaluateAssertion`/`buildAssertions`）、提取（`applyExtract`）、`md5`/`generateSignature`、URL 构建、响应体解析。无 I/O。
- **`registry.js`** — 定义期校验（`defineScenario`、`defineConfig`、`registerScenario`、`registerConfig`、`registerAdapter`）。快速失败，报错信息带场景/步骤/断言编号。
- **`engine.js`** — 执行：`createEngine` → `runScenario` → `runStep`。处理 retryUntil、每步骤 `timeoutMs`、取消/超时语义（结构化 `scenarioTimedOut`/`scenarioContext` 标记，而非本地化消息匹配）、适配器分发，以及将 `extract` 写入 `runtime.vars`。
- **`adapter-types.js`** — 校验适配器协议（必需 `execute`；可选 `initialize`/`matches`/`beforeExecute`/`afterExecute`/`onError`/`dispose`）。

按目标环境的入口：

- `index.js`（浏览器 + 中性环境）重新导出公共 API；`node.js` 增加仅 Node 的 `createNodeIo`、`loadConfigFile`、`loadScenarioFile`；`cli.js` 为 CLI。
- **`browser/`** — 工作台。`app.js`（`createApp`）委托给 `browser/ui/runtime.js`（`createWorkbenchRuntime`），后者是**同一套** `engine.js` + `core.js` 之上的薄 UI 层：步骤执行直接调用 `engine.runStep`，`always`/stop/SKIP 调度与 `engine.runScenario` 同口径。`tests/parity.test.js` 对拍 core 断言与 resolve 语义，执行调度由 `tests/browser.test.mjs` 覆盖（不保证全量执行语义对拍）。`browser/tailwind.generated.js` 中的 Tailwind CSS 由 `ui/ui-view.js`、`ui-adhoc.js`、`runtime.js` 生成。

值得内化的执行模型：

- 场景/配置文件是**可执行代码**，运行在 `node:vm` 沙箱（`node/loader.js`）中，全局暴露 `ScenarioTest`。场景文件必须调用 `ScenarioTest.registerScenario(id, ScenarioTest.defineScenario({...}))`；配置文件调用 `ScenarioTest.registerConfig(ScenarioTest.defineConfig({...}))`。配置中场景列表的 `id` **必须等于**该文件注册的 `id`。
- `node/io.js` 实现 `fileUpload`（FormData）与 `saveResponseAs`，二者均受 `utils/path-validator.js`（路径穿越防护）约束，保证写入不超出配置工作区。
- `init`（`cli.js` 的 `initCommand` + `init-templates.js`）写出一个只含场景数据的项目：`scenario-test/scenario.config.js`、`README.md`、`start-scenario-test.cmd`（v23 起运行时去项目化，不再落 `.scenario-test/` 副本、版本锁或 `index.html`）。运行时统一由安装方提供，落在用户级 `~/.scenario-test/runtime/<版本>/`（v24 起 Skill 不再内嵌运行时）；`serve` 动态生成工作台页并经虚拟路由 `/__scenario-test__/scenario-test.umd.js` 提供 UMD；`doctor` 用 `legacy-runtime` 检查提示旧副本、`config-load`/`scenario-register` 的 FAIL 附带升级提示，升级以能力错（contract 不匹配）驱动而非版本锁。
- `serve` 是静态服务器 + 同源代理：向 HTML 注入 `window.__SCENARIO_TEST_SERVE_PROXY__`，按浏览器当前环境逐请求选择 `baseUrl`（内部头 `X-Scenario-Test-Env` 转发前剔除），将未匹配的请求转发到目标并剥离逐跳（hop-by-hop）头，使工作台无需 CORS。实现位于 `src/cli/serve-server.js`（`createServeServer`），`src/cli.js` 只负责参数与启动。项目可在 `serve-extensions/*.mjs` 放置扩展（default 导出 `{ name, handle(request, response, pathname) => boolean }`，返回 true 表示接管），在静态文件与代理之前挂入同服务同端口的本地能力（如浏览器 e2e 触发器）；加载器见 `src/cli/serve-extensions.js`，写方法统一强制本机来源校验。

## 生成文件——请勿手改

以下文件由 `npm run build`（经 `scripts/build.mjs` / `scripts/generate-dts.mjs`）生成，切勿直接编辑：

- `src/version.generated.js`（来自 `package.json` 的版本号）
- `src/browser/tailwind.generated.js`
- `src/e2e/ui/app.generated.js`、`src/e2e/ui/style.generated.js`（E2E 面板打包）
- `dist/*`（umd/esm/cjs/cli/d.ts/capabilities.json + 两份 AI 规则 md）
- `dist/scenario-test-capabilities.json`、`dist/scenario-test.d.ts`、`dist/AI_SCENARIO_PROMPT.md`、`dist/SCENARIO_PATTERNS.md`（`contract.js` / `init-templates.js` 的投射）

**以上全部在 `.gitignore` 中，不进版本库**。`npm test` 检测到产物缺失或比源码旧时会自动先构建一次，因此克隆后无需手动 build。

若修改了 `package.json` 的版本号或 DSL，请运行 `npm run build` 以一致地重新生成。

## 交付与纠错（取经团队规范）

- **交付必须附 proof**：测试输出、`npm run check`/`check:all` 结果、相关 diff 文件列表，至少一项可验证产物；缺 proof 段 = 自动打回，不算完成。
- **被打回必须落成检查**：同一问题被打回一次，问自己"能不能变成确定性检查"——能写成 `tests/` 断言、`contract.js` 校验、`check:eol` 或 lint 规则的，落成代码；不能代码化的（如"改动越界"），落成 AGENTS.md 条目。绝不再只在对话里提醒一遍。
- **proof 里的 diff 口径**：`git diff` 要剔出构建产物（`dist/*`、`src/**/*.generated.js`、`skills/**/runtime/`、`release/`）——这些是 `npm run build` / `build:runtime` 的机械产物，不算任务范围；实质改动只看 `src/`、`tests/` 等手写文件。

## 发版

`master` 只保留源码，**GitHub Release 才是分发产物**：推 tag `vX.Y.Z` 触发 `.github/workflows/release.yml`，CI 构建 → 打包 `scenario-test-runtime-vX.Y.Z.tar.gz` + `.sha256` → 自检 → 建 Release 挂资产。npm Registry 不再是分发渠道：`package.json` 为 `private`，不执行 `npm publish`。

发版只需：更新 `package.json`/`package-lock.json`/`CHANGELOG.md` 版本号，同步 `scripts/install.ps1`/`install.sh` 的 `$ScenarioTestVersion`（两者是发布包版本的唯一字面量）、`SKILL.md` 的 `metadata.version` 与 README 的固定 Tag，`npm run check:all`，提交，打 tag 推送后由 CI 发布。完整步骤见 `docs/RELEASING.md`。
