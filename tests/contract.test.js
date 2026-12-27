import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
    ASSERTION_META_KEYS,
    ASSERTION_OPERATORS,
    CONTRACT_VERSION,
    GLOBAL_TYPES,
    RESERVED_VARS,
    contract
} from "../src/index.js";
import { VERSION } from "../src/version.generated.js";

test("contract 元信息：contractVersion 为正整数（新增能力时递增），runtimeVersion 复用 VERSION", () => {
    assert.ok(Number.isInteger(CONTRACT_VERSION) && CONTRACT_VERSION >= 1);
    assert.equal(contract.contractVersion, CONTRACT_VERSION);
    assert.equal(contract.runtimeVersion, VERSION);
});

test("contract 与 core 导出名单一致（同一份名单）", () => {
    assert.deepEqual(ASSERTION_OPERATORS, Object.keys(contract.assertions.operators));
    assert.deepEqual(ASSERTION_META_KEYS, [...contract.assertions.metaKeys]);
    assert.deepEqual(RESERVED_VARS, [...contract.reservedVars]);
    assert.deepEqual(GLOBAL_TYPES, [...contract.globals.types]);
});

test("每个操作符含说明；数值比较操作符标注有限 number 约束", () => {
    for (const [name, meta] of Object.entries(contract.assertions.operators)) {
        assert.equal(typeof meta.description, "string");
        assert.ok(meta.description.length > 0, `操作符 ${name} 缺少说明`);
        assert.equal(typeof meta.valueType, "string");
    }
    assert.equal(contract.assertions.numericOperators.length, 4);
    for (const op of contract.assertions.numericOperators) {
        assert.equal(contract.assertions.operators[op].valueType, "finiteNumber");
    }
});

test("when 来源含 vars/suite/lastResponse/status；extract 来源、作用域与 required 语义；保留变量；generatedVars 类型", () => {
    assert.deepEqual(contract.when.sources, ["vars", "suite", "lastResponse", "status"]);
    assert.deepEqual(contract.when.targets, ["status"]);
    assert.deepEqual(contract.assertions.from, ["body", "vars", "suite", "headers", "bodyText"]);
    assert.deepEqual(contract.assertions.targets, ["status", "duration"]);
    assert.deepEqual(contract.extract.from, ["body", "headers", "bodyText", "response"]);
    assert.deepEqual(contract.extract.scopes, ["step", "suite"]);
    assert.deepEqual(contract.extract.targets, ["status", "duration"]);
    assert.deepEqual(contract.extract.metaKeys, ["name", "path", "from", "target", "header", "required", "default", "scope"]);
    assert.equal(contract.extract.scope, "step");
    assert.equal(contract.extract.required, "boolean");
    assert.deepEqual(contract.reservedVars, ["runId", "runNo", "__proto__", "constructor", "prototype"]);
    assert.deepEqual(contract.generatedVars.types, ["timestamp", "uuidHex", "md5", "signature", "idcard", "luhn", "phone", "uscc", "uuid", "enum"]);
});

test("config/scenario 关键字段含 manual；CLI 命令与参数含 capabilities/doctor/fail-on-skip", () => {
    assert.ok(contract.config.configKeys.includes("requestTimeoutMs"));
    assert.ok(contract.config.configKeys.includes("baseUrl"));
    assert.ok(contract.config.configKeys.includes("envs"));
    assert.ok(contract.config.scenarioItemKeys.includes("id"));
    assert.ok(contract.config.scenarioItemKeys.includes("url"));
    assert.ok(contract.config.scenarioItemKeys.includes("manual"));
    assert.equal(contract.config.manual.type, "boolean");
    assert.ok(contract.scenario.keys.includes("steps"));
    assert.ok(contract.scenario.stepKeys.includes("assertions"));
    assert.ok(contract.scenario.stepKeys.includes("when"));
    assert.ok(contract.scenario.stepKeys.includes("retryUntil"));
    assert.deepEqual(contract.scenario.failurePolicies, ["stop", "continue"]);
    for (const command of ["run", "serve", "init", "capabilities", "doctor", "import"]) {
        assert.ok(contract.cli.commands.includes(command), `CLI 命令缺少 ${command}`);
    }
    for (const option of ["har", "curl", "output", "host", "max-entries"]) {
        assert.equal(contract.cli.options[option].kind, "value", `import 选项缺少 --${option}`);
    }
    assert.equal(contract.cli.options.output.aliases[0], "out");
    assert.equal(contract.cli.options["max-entries"].parse, "number");
    assert.equal(contract.cli.options["fail-on-skip"].kind, "flag");
    assert.equal(contract.cli.options.json.kind, "flag");
    assert.deepEqual(contract.cli.options.token.aliases, ["authorization"]);
    assert.equal(contract.cli.options.config.kind, "value");
    assert.equal(contract.cli.options.clean?.kind, "flag", "init 应提供 --clean 清理旧副本");
    assert.equal(contract.cli.options["library-url"], undefined, "--library-url 已随运行时去项目化移除");
    // 子命令专属帮助：说明/示例与选项归属均来自 contract，供 cli.js 过滤渲染
    for (const command of contract.cli.commands) {
        const help = contract.cli.commandHelp[command];
        assert.ok(help, `CLI 命令 ${command} 缺少 commandHelp`);
        assert.equal(typeof help.summary, "string");
        assert.ok(help.summary.length > 0, `CLI 命令 ${command} 缺少说明`);
        assert.ok(help.usage.length > 0, `CLI 命令 ${command} 缺少用法示例`);
        assert.ok(help.examples.length > 0, `CLI 命令 ${command} 缺少示例`);
    }
    for (const [name, spec] of Object.entries(contract.cli.options)) {
        assert.ok(Array.isArray(spec.commands) && spec.commands.length > 0, `CLI 选项 --${name} 缺少命令归属`);
        for (const command of spec.commands) {
            assert.ok(contract.cli.commands.includes(command), `CLI 选项 --${name} 归属未知命令 ${command}`);
        }
    }
});

test("contract.engines 与 package.json engines 一致", () => {
    const packageInfo = JSON.parse(fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../package.json"), "utf8"));
    assert.equal(contract.engines.node, packageInfo.engines.node);
});

test("init 模板（AI Prompt/Patterns/README）能力名单从 contract 投影，无手抄名单", async () => {
    // v23 起规则文件统一由安装方提供（runtime/AI_SCENARIO_PROMPT.md、SCENARIO_PATTERNS.md），
    // 源码侧仍在 init-templates.js 维护单一事实来源，经 test/build 同步到 Skill 运行时
    const { AUTHORING_PROMPT, SCENARIO_PATTERNS, createProjectFiles } = await import("../src/init-templates.js");
    const prompt = AUTHORING_PROMPT;
    const patterns = Array.isArray(SCENARIO_PATTERNS) ? SCENARIO_PATTERNS.join("\n") : SCENARIO_PATTERNS;
    const readme = createProjectFiles("scenario-test")["scenario-test/README.md"];
    const operators = Object.keys(contract.assertions.operators);
    for (const op of operators) {
        assert.ok(prompt.includes(op), `AI Prompt 缺少操作符 ${op}`);
        assert.ok(patterns.includes(op), `SCENARIO_PATTERNS 缺少操作符 ${op}`);
        assert.ok(readme.includes(op), `README 模板缺少操作符 ${op}`);
    }
    // globals 类型投影
    for (const type of contract.globals.types) {
        assert.ok(readme.includes(`\`${type}\``), `README 模板缺少 globals 类型 ${type}`);
    }
    // when 来源投影（契约新增来源必须同步到 AI Prompt 与模式库）
    for (const source of contract.when.sources) {
        assert.ok(prompt.includes(`from: "${source}"`), `AI Prompt 缺少 when 来源 ${source}`);
        assert.ok(patterns.includes(`from: '${source}'`), `SCENARIO_PATTERNS 缺少 when 来源 ${source}`);
    }
    // 规则文件不再随仓库提交副本：构建时由 build.mjs 投影进 dist/，再随发布包分发。
    // 这里校验构建产物的投影一致性（未构建时先构建，与 npm test 的自愈口径一致）。
    const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");
    assert.equal(fs.existsSync(path.join(distDir, "AI_SCENARIO_PROMPT.md")), true, "请先执行 npm run build 生成 dist/AI_SCENARIO_PROMPT.md");
    const promptMd = fs.readFileSync(path.join(distDir, "AI_SCENARIO_PROMPT.md"), "utf8");
    const patternsMd = fs.readFileSync(path.join(distDir, "SCENARIO_PATTERNS.md"), "utf8");
    assert.equal(promptMd, `${prompt.trimEnd()}\n`, "dist/AI_SCENARIO_PROMPT.md 与源码投影不一致");
    assert.equal(patternsMd, `${patterns.trimEnd()}\n`, "dist/SCENARIO_PATTERNS.md 与源码投影不一致");
});

test("对外接入文档使用 Skill 和当前版本的安装脚本", () => {
    const scenarioPrompt = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../docs/AI_SCENARIO_PROMPT.md"), "utf8");
    const examplesIndex = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../examples/EXAMPLES_INDEX.md"), "utf8");
    assert.match(scenarioPrompt, /仓库预览/);
    assert.match(scenarioPrompt, /业务用户不要直接复制本文件/);
    assert.match(scenarioPrompt, /实际执行时，以.*运行时.*文件为准/);
    assert.match(scenarioPrompt, /不复制完整模板和操作符名单/);
    // README 是 Skill 查找固定版本安装脚本的入口，版本须与当前运行时一致。
    const readme = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../README.md"), "utf8");
    const skill = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../skills/scenario-test/SKILL.md"), "utf8");
    const quickInstall = readme.match(/^## 快速接入\s*\n[\s\S]*?(?=^##\s|$(?![\s\S]))/m)?.[0] ?? "";
    assert.ok(quickInstall, "README 缺少 Skill 快速接入章节");
    assert.match(readme, /npx skills add duyiliu\/scenario-test#v[\d.]+ --skill scenario-test -g/);
    assert.match(readme, new RegExp(`duyiliu/scenario-test#v${VERSION.replaceAll(".", "\\.")}`), "README 应钉住当前发布版本的 Skill Tag");
    assert.match(skill, new RegExp(`version: "${VERSION.replaceAll(".", "\\.")}"`), "SKILL.md metadata.version 须与运行时版本一致");
    assert.match(quickInstall, /Skill/);
    assert.match(quickInstall, /doctor/);
    // v0.16.0 起安装脚本从 raw.githubusercontent 的 tag 路径取（不再走 jsDelivr，
    // 因为产物在 Release 资产里，仓库内只需脚本本身）。
    assert.match(quickInstall, new RegExp(`scenario-test/v${VERSION}/scripts/install\\.ps1`));
    assert.match(quickInstall, new RegExp(`scenario-test/v${VERSION}/scripts/install\\.sh`));
    assert.match(skill, /诊断、执行与工作台统一使用运行时 CLI/);
    assert.match(readme, /默认.*免 npm|免 npm.*默认/);
    assert.match(readme, /scenario-test-cli\.cjs/);
    assert.match(readme, /SCENARIO_TEST_SOURCE/);

    const quickStart = examplesIndex.match(/^##\s+[^\n]*快速开始[^\n]*\n[\s\S]*?(?=^##\s|$(?![\s\S]))/mi)?.[0] ?? "";
    assert.ok(quickStart, "示例索引缺少业务接入快速开始章节");
    // 示例快速开始必须坚持默认免 npm；不得把 npm install 或源码构建写成业务接入默认步骤
    assert.match(quickStart, /默认.*免 npm|免 npm.*默认/);
    assert.doesNotMatch(quickStart, /\bnpm\s+install\b|\bgit\s+clone\b|\bnpm\s+run\s+build\b/);
    assert.match(quickStart, /Skill/);
    assert.match(quickStart, /AI_SCENARIO_PROMPT\.md/);
    assert.match(quickStart, /无需复制/);
    assert.doesNotMatch(examplesIndex, /两次 Prompt/);

    // 一键安装脚本锁定免 npm 单一路径：按固定版本从 GitHub Release 下载整包运行时
    // 后解压到版本目录；npm 已不再是分发渠道，脚本不得再出现 npm 安装分支。
    const installSh = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../scripts/install.sh"), "utf8");
    const installPs1 = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../scripts/install.ps1"), "utf8");
    for (const script of [installSh, installPs1]) {
        assert.match(script, /scenario-test-cli\.cjs/);
        assert.match(script, /github\.com\/duyiliu\/scenario-test\/releases\/download\/v/, "默认下载源应指向 GitHub Release 资产");
        assert.match(script, /scenario-test-runtime-v/, "下载物应是整包运行时 tar.gz");
        assert.match(script, /\.sha256/, "应校验整包 sidecar 哈希");
        assert.match(script, new RegExp(VERSION.replaceAll(".", "\\.")), "默认版本应固定到当前版本");
        assert.doesNotMatch(script, /api\.github\.com/);
        assert.doesNotMatch(script, /registry\.npmjs\.org/);
        assert.match(script, /SCENARIO_TEST_SOURCE|Source/);
        assert.doesNotMatch(script, /SCENARIO_TEST_USE_NPM|-UseNpm/);
        assert.doesNotMatch(script, /npm install/);
        assert.doesNotMatch(script, /npx @yc_yzkj\/scenario-test/);
        // 产物不入库后，脚本不得再按 Tag 逐文件下载
        assert.doesNotMatch(script, /cdn\.jsdelivr\.net/, "不再从仓库内目录逐文件下载");
    }
});
