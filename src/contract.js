// scenario-test DSL Contract —— 三方能力发现的唯一事实来源
//
// 本模块是运行时（core/registry/engine/cli）与对外投影
// （capabilities 命令、dist/scenario-test-capabilities.json、scenario-test.d.ts、
//  init 生成的 AI Prompt / Patterns / README、doctor AI 规则检查）共同消费的
// 机器可读契约。README / AI Prompt 只能描述 contract，不能反向驱动代码。
//
// 规则：
//   - contract 一旦发布即不可变；新增能力时递增 contractVersion 并保留旧字段。
//   - 不要在本模块手写 runtime 版本，统一复用 version.generated.js 的 VERSION。
import { VERSION } from "./version.generated.js";

// v14：[*] 通配提取；v15：retryUntil 指数退避；v16：shape/always/suite/tags/envs.vars 与本地 CLI 增强；
// v17：suite 命名空间（跨场景共享，when/断言 from:"suite"）；v18：request 键白名单（requestKeys）；
// v20：用户级项目登记（projects 命令、serve 固定端口、--open/--reassign）
// v23：运行时去项目化——项目不再落 .scenario-test 运行时副本，执行/工作台统一使用安装方运行时；
//       init 移除 --library-url、新增 --clean 清理旧副本
// v24：contains 操作符（includes 同口径别名）与 jsonSchema 结构化深校验（shape 完整版）
// v25：同一场景并发执行（--workers/--same-scenario），支持启动屏障、worker 变量与共享请求键
// v26：CLI 子命令各自拥有帮助——命令说明/示例与选项归属进入 contract，--help 按命令过滤选项
export const CONTRACT_VERSION = 26;

// retryUntil 允许的键：字段定义与 scenario.retryUntilKeys 共用同一冻结数组，
// 避免两份名单只改一处（v18 起消除重复列表）
const RETRY_UNTIL_KEYS = Object.freeze(["maxAttempts", "intervalMs", "maxElapsedMs", "retryOn", "intervalFactor", "maxIntervalMs"]);

export const contract = Object.freeze({
    contractVersion: CONTRACT_VERSION,
    runtimeVersion: VERSION,

    // 运行时要求（与 package.json engines 保持一致，doctor 据此校验 Node 版本）
    engines: Object.freeze({ node: ">=22" }),

    assertions: Object.freeze({
        // 断言对象允许的元数据键（非操作符键）
        metaKeys: Object.freeze(["name", "path", "from", "target", "header", "implicit"]),
        // 断言目标 target 的取值：status=HTTP 状态码，duration=本次请求耗时（毫秒，引擎挂载在 response.durationMs）
        targets: Object.freeze(["status", "duration"]),
        // 断言数据来源 from 的取值（缺省按 body 取值）；suite=本次 run 跨场景共享命名空间
        from: Object.freeze(["body", "vars", "suite", "headers", "bodyText"]),
        // from:"headers" 配 path 时首段按 HTTP 头名大小写不敏感匹配（HTTP 头名不区分大小写，
        // HTTP/2 响应头全小写），与 header 简写、extract 的 from:"headers" 同口径；
        // 首段之后的子路径在头值上取，from:"response" 与模板 lastResponse.headers.* 仍按精确键匹配
        note: "from: \"headers\" 配 path 时首段头名大小写不敏感匹配（与 header 简写、extract 同口径）；首段后的子路径在头值上取，from: \"response\" 与模板 lastResponse.headers.* 仍按精确键匹配。裸 path 支持通配段 [*]：仅在数组上展开，非数组按路径缺失处理；元素缺失该子路径时跳过（不产生 undefined 洞）；连续通配（如 groups[*].members[*].id）展平为一级数组。items[*].id 产出 [1,2,3]，可直接配合 each/length/includes 等操作符断言。",
        // 断言操作符：键为操作符名；valueType 描述期望值类型约束，
        // finiteNumber 表示实际值与期望值都必须是有限 number（不做字符串隐式转换）
        operators: Object.freeze({
            exists: Object.freeze({
                description: "字段存在且非 null/空串（exists: true），或不存在（exists: false）",
                valueType: "boolean"
            }),
            equals: Object.freeze({
                description: "实际值与期望值 JSON 深比较相等",
                valueType: "any"
            }),
            notEquals: Object.freeze({
                description: "实际值与期望值 JSON 深比较后取反",
                valueType: "any"
            }),
            includes: Object.freeze({
                description: "数组包含期望项，或字符串包含期望子串",
                valueType: "any"
            }),
            contains: Object.freeze({
                description: "includes 的别名（同口径）：数组包含期望项（深比较），或字符串包含期望子串；仅为常用命名习惯提供，语义与 includes 完全一致",
                valueType: "any"
            }),
            each: Object.freeze({
                description: "数组逐项断言：实际值必须是数组，expected 为子断言定义对象或其数组，对每个元素套用子断言（子断言 path 相对元素自身，期望值支持模板变量）；任一元素任一子断言失败则整体失败，空数组恒通过，非数组实际值直接失败",
                valueType: "assertion"
            }),
            jsonSchema: Object.freeze({
                description: "JSON Schema 子集深校验（shape 完整版）：支持断言键白名单内的结构/数值/字符串/数组/组合关键字与 boolean 子模式，失败明细定位到字段路径；$ref 不解析、未知键定义期即拒",
                valueType: "schema"
            }),
            shape: Object.freeze({
                description: "结构级校验（jsonSchema-lite）：按 type/required/properties/items/enum/additionalProperties 校验响应结构，失败明细定位到字段路径与期望/实际类型",
                valueType: "any"
            }),
            matches: Object.freeze({
                description: "正则表达式匹配字符串化后的实际值",
                valueType: "string"
            }),
            oneOf: Object.freeze({
                description: "实际值属于期望候选数组之一（深比较）",
                valueType: "array"
            }),
            startsWith: Object.freeze({
                description: "字符串化后的实际值以期望值开头（大小写敏感；null/undefined 实际值视为空串）",
                valueType: "string"
            }),
            endsWith: Object.freeze({
                description: "字符串化后的实际值以期望值结尾（大小写敏感；null/undefined 实际值视为空串）",
                valueType: "string"
            }),
            length: Object.freeze({
                description: "数组元素个数 / 字符串字符数 / 对象键数等于期望值；非容器类型（number/boolean/null）直接失败",
                valueType: "finiteNumber"
            }),
            gt: Object.freeze({
                description: "实际值大于期望值",
                valueType: "finiteNumber"
            }),
            gte: Object.freeze({
                description: "实际值大于等于期望值",
                valueType: "finiteNumber"
            }),
            lt: Object.freeze({
                description: "实际值小于期望值",
                valueType: "finiteNumber"
            }),
            lte: Object.freeze({
                description: "实际值小于等于期望值",
                valueType: "finiteNumber"
            })
        }),
        // 只接受有限 number 的操作符（与 operators 中 valueType: "finiteNumber" 一致）
        numericOperators: Object.freeze(["gt", "gte", "lt", "lte"]),
        // shape 断言支持的结构键与类型名（jsonSchema-lite，不引入依赖）
        shape: Object.freeze({
            keys: Object.freeze(["type", "required", "properties", "items", "enum", "additionalProperties"]),
            types: Object.freeze(["object", "array", "string", "number", "integer", "boolean", "null"]),
            note: "shape 是对响应结构的轻量 JSON Schema 子集校验：type 支持 object/array/string/number/integer/boolean/null；required 为对象必填键数组；properties 为逐字段子 schema；items 为数组元素子 schema；enum 为深比较候选值数组；additionalProperties 默认 true，声明 false 时未知键失败。未识别 shape 键定义期即拒。additionalProperties:false 对含动态字段的响应可能误报，动态字段场景请保留默认或改用逐字段断言"
        }),
        // jsonSchema 断言支持的键与 format 值（JSON Schema draft-07 常用子集，不引入依赖、不解析 $ref）
        jsonSchema: Object.freeze({
            keys: Object.freeze([
                "$schema", "$id", "$defs", "title", "description", "comment", "default", "examples", "definitions",
                "type", "const", "enum", "format",
                "required", "properties", "patternProperties", "additionalProperties", "propertyNames",
                "minProperties", "maxProperties", "dependentRequired", "dependentSchemas",
                "items", "additionalItems", "contains", "minItems", "maxItems", "uniqueItems",
                "minLength", "maxLength", "pattern",
                "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf",
                "allOf", "anyOf", "oneOf", "not", "if", "then", "else"
            ]),
            formats: Object.freeze([
                "date-time", "date", "time", "duration", "email", "hostname", "uri", "uri-reference",
                "ipv4", "ipv6", "uuid", "json-pointer", "regex", "byte", "int32", "int64", "float", "double"
            ]),
            note: "jsonSchema 是 JSON Schema draft-07 常用子集深校验（shape 完整版）：type 支持 object/array/string/number/integer/boolean/null 或其数组；子模式可写对象或 boolean（false 永不匹配）。关键字按类型分派：minimum/maximum/exclusiveMinimum/exclusiveMaximum/multipleOf 仅对数字生效；minLength/maxLength/pattern 仅对字符串；properties/patternProperties/additionalProperties（可写 schema）/required/minProperties/maxProperties/dependentRequired/dependentSchemas/propertyNames 仅对对象；items（可写 schema 数组做元组校验）/additionalItems/contains/minItems/maxItems/uniqueItems 仅对数组；allOf/anyOf/oneOf/not/if-then-else 组合器与 const/enum/format 对任意类型生效；未声明 type 时按 JSON Schema 规范处理（关键字对不匹配类型不生效），结构断言建议始终显式声明 type。format 仅支持 formats 列出的值（白名单外定义期即拒，避免静默不校验的假绿）。不解析 $ref（本机子集无远程/循环引用），definitions/$defs 仅作声明存放。未识别键定义期即拒"
        })
    }),

    when: Object.freeze({
        // when 对象形式的来源：vars=已提取变量；suite=本次 run 共享变量；lastResponse=上一步响应 body（path 子路径取值口径同 extract from:"body"）；status=上一步 HTTP 状态码（数值）
        sources: Object.freeze(["vars", "suite", "lastResponse", "status"]),
        // when 对象形式也可用 target 读取上一步响应级通道，目前仅 status（与断言 target 白名单的 status 对齐）
        targets: Object.freeze(["status"]),
        note: "when 对象形式支持 from: vars / suite / lastResponse / status（lastResponse 取上一步响应 body，status 取上一步 HTTP 状态码），也可用 target: \"status\" 读取上一步状态码；第一步无上一步响应时按来源缺失处理、条件不成立，不中断场景。非对象形式（模板字符串/布尔）保持真值语义；suite 为本次 run 跨场景共享变量"
    }),

    extract: Object.freeze({
        // extract 项允许的键（与断言 metaKeys 同思路：未识别键定义期即拒，
        // 防止 heder/fromm 等拼错静默落到默认 body 来源）
        metaKeys: Object.freeze(["name", "path", "from", "target", "header", "required", "default", "scope"]),
        // 提取作用域：step（默认，仅当前场景可见）/ suite（写入本次 run 的共享变量，后续场景可引用）
        scopes: Object.freeze(["step", "suite"]),
        // extract 支持的来源（默认 body）
        // from:"headers" 配 path 时首段头名按大小写不敏感匹配（与断言 from:"headers"、header 简写同口径）；
        // 首段之后的子路径在头值上取，from:"response" 仍按精确键匹配
        from: Object.freeze(["body", "headers", "bodyText", "response"]),
        // extract 支持的目标（与断言 targets 的子集：status=HTTP 状态码）
        targets: Object.freeze(["status", "duration"]),
        // required 语义：路径不存在时 required: true 使当前步骤失败，默认缺失产生 warning
        required: "boolean",
        // default 语义：路径不存在时取声明的兜底值（支持模板），与 required 互斥
        default: "any",
        // scope 语义：step（默认，写入当前场景 runtime.vars）或 suite（写入本次 run 共享的
        // runtime.suite，后续场景可用 {{suite.<name>}} 引用；为兼容 v16 同时以最低优先级
        // 合并进 vars，{{vars.<name>}} 仍可读取）；CLI 每个场景启动时取 suite 快照、
        // 结束时合并，默认串行写序即清单顺序，并发写序为完成顺序
        scope: "step",
        note: "target: \"duration\" 提取单次请求耗时（毫秒，response.durationMs），不含重试等待；也可用 from: \"response\", path: \"durationMs\"。required: true 且路径不存在时当前步骤失败；声明 default 时缺失取兜底值（支持模板、不产生 warning）；否则缺失产生 warning（不含响应内容），变量为 undefined；required 与 default 互斥，只能声明其一；from: \"headers\" 配 path 时首段头名大小写不敏感匹配（与断言 from: \"headers\"、header 简写同口径），首段后的子路径在头值上取，from: \"response\" 仍按精确键匹配。scope: \"suite\" 时提取结果写入本次 run 共享的 suite 命名空间（模板用 {{suite.<name>}} 引用；为兼容 v16，后续场景也可用 {{vars.<name>}} 读取，配置/场景 vars 同名时优先；CLI 每个场景启动时取快照、结束时合并，默认串行按清单顺序，并发时按完成顺序、同名键后完成者覆盖；默认 scope: \"step\" 仍写入当前场景 vars）。path 支持通配段 [*]：items[*].id 逐元素提取 id 产出数组，空数组产出 []；元素缺失子路径时跳过该元素；通配段只在数组上展开，非数组按路径缺失处理（required/default/warning 照常生效）；连续通配展平为一级数组。"

    }),

    // 运行时自动生成的保留变量：禁止在 vars/envVars/generatedVars/extract 中声明或覆盖。
    // __proto__/constructor/prototype 为原型链安全键：声明同名变量会触发对象原型
    // 改写（写入）或取到继承成员（读取），使断言结果被污染，一并禁止
    reservedVars: Object.freeze(["runId", "runNo", "__proto__", "constructor", "prototype"]),

    generatedVars: Object.freeze({
        types: Object.freeze(["timestamp", "uuidHex", "md5", "signature", "idcard", "luhn", "phone", "uscc", "uuid", "enum"]),
        note: "证件/卡号/号码类测试造数（顺序码与中间数字均由 runId 与变量名确定性派生：每轮变化、轮内不同名变量互异，撞业务唯一约束时重跑即换号）。"
            + " idcard：中国大陆 18 位身份证号，birthDate 必填（YYYY-MM-DD 合法日历日期）、gender 可选（MALE/FEMALE，默认 MALE）、regionCode 可选（6 位数字，缺省从真实测试区划池按轮次派生），校验位按 GB 11643 计算。"
            + " luhn：银行卡号，length 可选（12-19，默认 16）、prefix 可选（数字卡头，默认 62），末位按 Luhn 算法校验。"
            + " phone：大陆手机号（1[3-9] 开头 11 位），prefix 可选（3 位号段，缺省从测试号段池按轮次派生）。"
            + " uscc：统一社会信用代码（18 位），regionCode 可选（6 位数字，默认 110100），登记管理/机构类别固定 91（企业法人），校验位按 GB 32100-2015 计算。"
            + " timestamp：可选 offset（相对当前时间的偏移，如 -7d/+8d/30m，数字+单位 ms/s/m/h/d/w）、unit（ms 默认/s，数值粒度）或 format（本地时间 token 组合 YYYY/MM/DD/HH/mm/ss，如 YYYY-MM-DD HH:mm:ss，输出字符串，与 unit 互斥），时间窗与过期类参数无需外部拼值。"
            + " uuid：带连字符 UUID v4（uuidHex 为 32 位无连字符十六进制），适配以 UUID 为业务主键的接口。"
            + " enum：从 values 候选集中按 weights（可选非负数字，缺省等权，权重为 0 者永不被选中）确定性抽取一个值——按 runId 与变量名派生，轮内稳定、跨轮变化，适配渠道/状态等枚举类参数需要随机但可复现的场景"
    }),

    globals: Object.freeze({
        // 全局参数类型：追加到每个请求的 header / cookie / query
        types: Object.freeze(["header", "cookie", "query"]),
        note: "全局参数支持 header / cookie / query 三种类型，步骤显式声明或 URL 已有同名参数优先"
    }),

    config: Object.freeze({
        // 配置对象顶层允许的键：defineConfig 按此名单拒绝拼写错误（requestTimeoutsMs/
        // baseUrll 等），勿在运行时另写第二份名单。envVars 仅保留历史配置兼容，
        // 运行时实际消费的是场景级 envVars。
        configKeys: Object.freeze([
            "envs", "defaultEnvKey", "globals", "vars", "scenarioVars", "variables",
            "scenarios", "requestTimeoutMs", "maxResponseBytes", "maxUploadBytes",
            "storagePrefix", "storageKeys", "baseUrl",
            "authorization", "nodePlugins", "envVars"
        ]),
        // 配置中 scenarios 清单项的字段（file/path 为 url 的兼容回退，不写入契约字段）
        scenarioItemKeys: Object.freeze(["id", "name", "url", "manual", "tags"]),
        environmentKeys: Object.freeze(["key", "name", "baseUrl", "globals", "authorization", "vars"]),
        variableKeys: Object.freeze(["name", "label", "env", "required", "defaultValue"]),
        baseUrl: Object.freeze({
            protocol: "http(s)",
            note: "环境 baseUrl 声明时必须是 http(s):// URL；未声明（或为空）时回退顶层 baseUrl，两者都为空时浏览器工作台使用当前页面地址，CLI run 仍需 --base-url 或配置 baseUrl"
        }),
        manual: Object.freeze({
            type: "boolean",
            note: "manual: true 表示场景需要人工准备数据或写数据，--all 默认排除，--scenario <id> 可显式执行"
        }),
        tags: Object.freeze({
            type: "string[]",
            note: "配置清单项声明 tags 用于 run --tag 筛选（重复参数之间为 OR，单个参数内逗号分隔为 AND；不会自动放行 manual:true 场景）；场景顶层 tags 为场景元数据"
        })
    }),

    retryUntil: Object.freeze({
        keys: RETRY_UNTIL_KEYS,
        // 可重试的失败类型：assertion=断言未通过（历史默认），error=网络/适配器执行异常，timeout=单次请求超时
        retryOn: Object.freeze(["assertion", "error", "timeout"]),
        defaultRetryOn: Object.freeze(["assertion"]),
        note: "retryOn 声明哪些失败类型参与 retryUntil 轮询，默认 [\"assertion\"]（保持既有语义）。包含 error/timeout 时，单次执行异常/请求超时不再立即跳出，而是记录最近一次错误后继续轮询，直到 maxAttempts 或 maxElapsedMs 用尽；用户取消始终立即终止、不参与重试。onAttempt 回调会携带 errorType/errorMessage"
            + "。intervalFactor 可选（默认 1，固定间隔），第 n 次重试等待 = intervalMs × intervalFactor^(n-1)；maxIntervalMs 可选封顶，最终仍受 100ms 下限与 maxElapsedMs 总时长约束"
    }),

    scenario: Object.freeze({
        keys: Object.freeze(["name", "steps", "vars", "envVars", "generatedVars", "failurePolicy", "tags"]),
        stepKeys: Object.freeze([
            "name", "method", "path", "params", "request", "status",
            "assertions", "extract", "when", "retryUntil", "timeoutMs",
            "saveResponseAs", "adapter", "always"
        ]),
        failurePolicies: Object.freeze(["stop", "continue"]),
        // step.request 对象允许的键：拼错（request.heders/bodyy）此前被运行期静默忽略，
        // 造成「以为带了认证头/请求体，实际没带」的假象；定义期按此名单拒绝
        requestKeys: Object.freeze([
            "method", "path", "params", "headers", "body", "fileUpload",
            "timeoutMs", "credentials", "redirect", "useEnvironmentAuthorization"
        ]),
        // retryUntil 允许的键；直接复用 contract.retryUntil.keys（同一冻结数组）
        retryUntilKeys: RETRY_UNTIL_KEYS,
        note: "always: true 的步骤在前置普通步骤失败（failurePolicy: stop）后仍会执行，用于 teardown；用户取消执行时不运行。retryUntil 第 n 次重试间隔 = intervalMs * intervalFactor^(n-1)，封顶 maxIntervalMs，且不低于 100ms"
    }),

    cli: Object.freeze({
        commands: Object.freeze(["run", "serve", "init", "capabilities", "doctor", "import", "projects"]),
        // 各子命令的专属帮助文案；选项归属由 options[*].commands 声明，
        // 帮助渲染只过滤 contract，不维护第二份选项名单。
        commandHelp: Object.freeze({
            run: Object.freeze({
                summary: "执行场景；不写子命令时默认进入 run。",
                usage: Object.freeze([
                    "node scenario-test-cli.cjs [run] [options]",
                    "node scenario-test-cli.cjs run <场景 id/name/url> [options]"
                ]),
                examples: Object.freeze([
                    "node scenario-test-cli.cjs run --config ./scenario-test/scenario.config.js --env local --scenario health-check",
                    "node scenario-test-cli.cjs run --all --report reports/result.html --junit reports/result.xml --json"
                ]),
                notes: Object.freeze([
                    "默认未指定 --all/--scenario 时仅执行清单第一个场景。",
                    "--all 执行配置中的全部自动场景；manual:true 场景须通过 --scenario 显式选择。"
                ])
            }),
            serve: Object.freeze({
                summary: "启动浏览器工作台与同源接口代理。",
                usage: Object.freeze([
                    "node scenario-test-cli.cjs serve [options]"
                ]),
                examples: Object.freeze([
                    "node scenario-test-cli.cjs serve --config ./scenario-test/scenario.config.js --env local --open",
                    "node scenario-test-cli.cjs serve --port 4301 --proxy-timeout 120000"
                ]),
                notes: Object.freeze([
                    "端口缺省复用项目登记；显式 --port 会更新登记。",
                    "浏览器请求先到工作台地址，再由同源代理转发到目标环境。"
                ])
            }),
            init: Object.freeze({
                summary: "在业务项目中初始化场景测试目录、配置与 AI 规则。",
                usage: Object.freeze([
                    "node scenario-test-cli.cjs init [options]"
                ]),
                examples: Object.freeze([
                    "node scenario-test-cli.cjs init --project . --dir scenario-test --no-input",
                    "node scenario-test-cli.cjs init --project . --dir scenario-test --e2e --no-input"
                ]),
                notes: Object.freeze([
                    "目标目录已存在时，交互模式可选择覆盖、保留或取消；非交互模式默认保留现有配置与场景。"
                ])
            }),
            capabilities: Object.freeze({
                summary: "输出当前运行时的 DSL 能力清单。",
                usage: Object.freeze([
                    "node scenario-test-cli.cjs capabilities [options]"
                ]),
                examples: Object.freeze([
                    "node scenario-test-cli.cjs capabilities",
                    "node scenario-test-cli.cjs capabilities --json"
                ]),
                notes: Object.freeze([
                    "--json 输出机器可读 JSON，内容与 dist/scenario-test-capabilities.json 一致。"
                ])
            }),
            doctor: Object.freeze({
                summary: "静态体检项目接入：Node 版本、配置/场景加载、DSL 校验与 AI 规则就绪检查。",
                usage: Object.freeze([
                    "node scenario-test-cli.cjs doctor [options]"
                ]),
                examples: Object.freeze([
                    "node scenario-test-cli.cjs doctor --config ./scenario-test/scenario.config.js",
                    "node scenario-test-cli.cjs doctor --config ./scenario-test/scenario.config.js --json"
                ]),
                notes: Object.freeze([
                    "发现问题时按项列出原因；有 FAIL 时退出码为 1。"
                ])
            }),
            import: Object.freeze({
                summary: "从 HAR 或 curl 命令生成可重放的场景草稿。",
                usage: Object.freeze([
                    "node scenario-test-cli.cjs import --har <文件> [options]",
                    "node scenario-test-cli.cjs import --curl \"<命令>\" [options]"
                ]),
                examples: Object.freeze([
                    "node scenario-test-cli.cjs import --har session.har --host api.example.com",
                    "node scenario-test-cli.cjs import --curl \"curl -X GET https://api.example.com/health\" --output scenarios/imported.js"
                ]),
                notes: Object.freeze([
                    "HAR 会过滤静态资源与 OPTIONS 预检；Authorization/Cookie 等敏感头替换为 {{vars.*}} 占位。"
                ])
            }),
            projects: Object.freeze({
                summary: "查看和管理本机项目登记与工作台端口。",
                usage: Object.freeze([
                    "node scenario-test-cli.cjs projects [list] [options]",
                    "node scenario-test-cli.cjs projects <子命令> [参数] [options]"
                ]),
                subcommands: Object.freeze([
                    Object.freeze({ name: "list", description: "列出登记项目（默认子命令）" }),
                    Object.freeze({ name: "set-port <端口>", description: "固定当前项目的工作台端口" }),
                    Object.freeze({ name: "set-default-port <端口>", description: "固定未登记项目的起始分配端口" }),
                    Object.freeze({ name: "ensure", description: "确保当前项目已登记，可按需分配端口" }),
                    Object.freeze({ name: "remove", description: "从登记中移除当前项目" })
                ]),
                examples: Object.freeze([
                    "node scenario-test-cli.cjs projects list",
                    "node scenario-test-cli.cjs projects set-port 4301",
                    "node scenario-test-cli.cjs projects ensure --port 4302 --reassign"
                ]),
                notes: Object.freeze([
                    "项目登记保存在用户级目录（可用 SCENARIO_TEST_HOME 隔离），不写入项目仓库。"
                ])
            })
        }),
        options: Object.freeze({
            config: { kind: "value", prop: "config", commands: Object.freeze(["run", "serve", "doctor", "projects"]), description: "场景配置文件" },
            env: { kind: "value", prop: "env", commands: Object.freeze(["run", "serve"]), description: "配置中的环境 key" },
            "base-url": { kind: "value", prop: "baseUrl", commands: Object.freeze(["run", "serve"]), description: "临时覆盖 Base URL" },
            scenario: { kind: "value", prop: "scenario", commands: Object.freeze(["run"]), description: "执行指定场景（可执行 manual:true 场景）" },
            vars: {
                kind: "value",
                prop: "vars",
                parse: "keyValue",
                repeatable: true,
                commands: Object.freeze(["run"]),
                description: "临时注入/覆盖配置变量（key=value，可重复；优先级最高，值支持 {{ }} 模板）"
            },
            timeout: { kind: "value", prop: "timeout", parse: "number", commands: Object.freeze(["run"]), description: "本次执行全局请求超时（毫秒），覆盖配置 requestTimeoutMs" },
            "proxy-timeout": { kind: "value", prop: "proxyTimeout", parse: "number", commands: Object.freeze(["serve"]), description: "serve 代理上游空闲超时（毫秒，默认 30000，上限 600000）" },
            insecure: { kind: "flag", prop: "insecure", commands: Object.freeze(["serve"]), description: "serve 代理跳过上游 https 证书校验（默认校验；仅内网自签联调环境使用）" },
            data: { kind: "value", prop: "dataFile", commands: Object.freeze(["run"]), description: "数据驱动执行：JSON/JSONL/CSV 数据集文件，每行变量集执行一次场景" },
            report: { kind: "value", prop: "report", commands: Object.freeze(["run"]), description: "输出自包含离线 HTML 报告到指定文件" },
            junit: { kind: "value", prop: "junit", commands: Object.freeze(["run"]), description: "输出 JUnit XML 报告到指定文件" },
            tag: {
                kind: "value",
                prop: "tags",
                repeatable: true,
                commands: Object.freeze(["run"]),
                description: "按标签筛选场景（可重复；重复参数之间为 OR，单个参数内逗号分隔为 AND）"
            },
            bail: { kind: "flag", prop: "bail", commands: Object.freeze(["run"]), description: "任一场景失败后不再启动后续场景（已执行场景跑完）" },
            "cookie-jar": { kind: "flag", prop: "cookieJar", commands: Object.freeze(["run"]), description: "run 为每个场景启用内存 Cookie Jar（自动携带 Set-Cookie，默认关闭）" },
            port: { kind: "value", prop: "port", parse: "number", commands: Object.freeze(["serve", "projects"]), description: "浏览器服务端口；缺省复用项目登记端口，首次自动分配（默认 4300），显式指定会更新登记" },
            open: { kind: "flag", prop: "open", commands: Object.freeze(["serve"]), description: "serve 监听成功后用默认浏览器打开工作台" },
            reassign: { kind: "flag", prop: "reassign", commands: Object.freeze(["serve", "projects"]), description: "serve 或 projects ensure：登记端口被占用时自动顺延到空闲端口并更新登记" },
            concurrency: { kind: "value", prop: "concurrency", parse: "number", commands: Object.freeze(["run"]), description: "run 多场景并发数，默认 1（串行）；场景内步骤始终保持串行" },
            workers: { kind: "value", prop: "workers", parse: "number", commands: Object.freeze(["run"]), description: "同一场景并发执行的 worker 数；必须与 --same-scenario 同时使用" },
            "same-scenario": { kind: "flag", prop: "sameScenario", commands: Object.freeze(["run"]), description: "将选定场景复制为 --workers 个并发实例，worker 通过启动屏障对齐首个请求" },
            "shared-request-key": { kind: "flag", prop: "sharedRequestKey", commands: Object.freeze(["run"]), description: "同场景并发时启用共享请求键模式，并注入 vars.sharedRequestKey=shared（可在场景中直接引用）" },
            e2e: { kind: "flag", prop: "e2e", commands: Object.freeze(["init"]), description: "init 可选初始化浏览器 E2E 项目" },
            project: { kind: "value", prop: "project", commands: Object.freeze(["init"]), description: "init 目标项目根目录" },
            dir: { kind: "value", prop: "dir", commands: Object.freeze(["init"]), description: "init 场景测试目录名" },
            "clean": { kind: "flag", prop: "clean", commands: Object.freeze(["init"]), description: "init 清理旧版项目内运行时副本（.scenario-test/ 与 index.html），不触碰配置与场景" },
            all: { kind: "flag", prop: "all", commands: Object.freeze(["run"]), description: "执行配置中的全部自动场景（默认排除 manual:true）" },
            force: { kind: "flag", prop: "force", commands: Object.freeze(["init"]), description: "init 覆盖已有文件（目标目录已存在时可交互选择）" },
            "no-input": { kind: "flag", prop: "noInput", commands: Object.freeze(["init"]), description: "init 非交互：目录已存在时按 keep（保留配置与场景）" },
            "fail-on-skip": { kind: "flag", prop: "failOnSkip", commands: Object.freeze(["run"]), description: "存在任何 SKIP 步骤时最终退出码为 1" },
            "allow-external-plugins": { kind: "flag", prop: "allowExternalPlugins", commands: Object.freeze(["run"]), description: "允许加载外部插件（有安全风险）" },
            json: { kind: "flag", prop: "json", commands: Object.freeze(["run", "capabilities", "doctor", "projects"]), description: "run/capabilities/doctor/projects 输出机器可读 JSON（stdout 纯净，人类可读进度与结论走 stderr）" },
            token: {
                kind: "value", prop: "authorization",
                aliases: ["authorization"],
                commands: Object.freeze(["run"]),
                description: "（已弃用）命令行传递授权令牌；推荐 SCENARIO_AUTH 环境变量"
            },
            har: { kind: "value", prop: "har", commands: Object.freeze(["import"]), description: "import：HAR 文件路径（- 表示从 stdin 读取）" },
            curl: { kind: "value", prop: "curl", commands: Object.freeze(["import"]), description: "import：curl 命令文本；单请求生成单步骤草稿" },
            output: {
                kind: "value", prop: "output", aliases: ["out"],
                commands: Object.freeze(["import"]),
                description: "import：输出场景文件（默认 scenarios/imported-<ts>.js）"
            },
            host: { kind: "value", prop: "host", commands: Object.freeze(["import"]), description: "import：仅导入指定主机（可逗号分隔多个）" },
            "max-entries": {
                kind: "value", prop: "maxEntries", parse: "number",
                commands: Object.freeze(["import"]),
                description: "import：最多导入请求数，默认 50（防超大 HAR 生成失控场景）"
            }
        })
    })
});
