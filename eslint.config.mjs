// scenario-test 的 lint 门禁。
//
// 设计取舍：只启用「能抓真实缺陷」的规则，不启用格式化规则（缩进/引号/分号）。
// 理由是本仓库代码风格已高度统一（4 空格、双引号），格式化规则只会在首次接入时
// 刷出成千上万条噪音，让门禁失去可信度；格式问题交给人工评审和既有约定。
//
// 规则分三类：
//   1. 运行时报错级：未定义变量、重复声明、无效正则、不可达代码——这些是真 bug。
//   2. 明确危险写法：== null 之外的松散相等、NaN 比较、自赋值、空解构等。
//   3. 可疑但不必阻断：未使用变量降为 warn，避免历史代码一次性卡死 CI。

export default [
    {
        ignores: [
            "dist/**",
            "node_modules/**",
            "src/**/*.generated.js",
            "src/browser/tailwind.generated.js",
            "src/e2e/ui/*.generated.js",
            "test-results/**",
            "docs/**",
        ],
    },
    {
        files: ["**/*.js", "**/*.mjs"],
        languageOptions: {
            ecmaVersion: "latest",
            sourceType: "module",
            globals: {
                // 浏览器端（src/browser、src/e2e/ui）用到的全局
                window: "readonly",
                document: "readonly",
                localStorage: "readonly",
                sessionStorage: "readonly",
                fetch: "readonly",
                console: "readonly",
                setTimeout: "readonly",
                clearTimeout: "readonly",
                setInterval: "readonly",
                clearInterval: "readonly",
                URL: "readonly",
                URLSearchParams: "readonly",
                Blob: "readonly",
                File: "readonly",
                FormData: "readonly",
                Headers: "readonly",
                Request: "readonly",
                Response: "readonly",
                AbortController: "readonly",
                TextEncoder: "readonly",
                TextDecoder: "readonly",
                performance: "readonly",
                structuredClone: "readonly",
                queueMicrotask: "readonly",
                crypto: "readonly",
                ReadableStream: "readonly",
                WritableStream: "readonly",
                TransformStream: "readonly",
                AbortSignal: "readonly",
                getComputedStyle: "readonly",
                Image: "readonly",
                FileReader: "readonly",
                DOMParser: "readonly",
                XMLHttpRequest: "readonly",
                WebSocket: "readonly",
                Worker: "readonly",
                atob: "readonly",
                btoa: "readonly",
                navigator: "readonly",
                location: "readonly",
                history: "readonly",
                alert: "readonly",
                confirm: "readonly",
                prompt: "readonly",
                requestAnimationFrame: "readonly",
                CustomEvent: "readonly",
                Event: "readonly",
                Node: "readonly",
                Element: "readonly",
                HTMLElement: "readonly",
                MutationObserver: "readonly",
                ResizeObserver: "readonly",
                IntersectionObserver: "readonly",
                // Node 端（src/node、src/cli、scripts、tests）
                process: "readonly",
                Buffer: "readonly",
                global: "readonly",
                globalThis: "readonly",
                __dirname: "readonly",
                __filename: "readonly",
                require: "readonly",
                module: "readonly",
                exports: "readonly",
                // 工作台注入
                ScenarioTest: "readonly",
            },
        },
        linterOptions: {
            reportUnusedDisableDirectives: "warn",
        },
        rules: {
            // —— 运行时报错级：这些一定会炸或一定是笔误 ——
            "no-undef": "error",
            "no-redeclare": "error",
            "no-dupe-keys": "error",
            "no-dupe-args": "error",
            "no-dupe-class-members": "error",
            "no-duplicate-case": "error",
            "no-unreachable": "error",
            "no-func-assign": "error",
            "no-import-assign": "error",
            "no-self-assign": "error",
            "no-self-compare": "error",
            "no-sparse-arrays": "error",
            "no-unsafe-negation": "error",
            "no-unsafe-optional-chaining": "error",
            "no-cond-assign": "error",
            "no-constant-condition": ["error", { checkLoops: false }],
            "no-empty-pattern": "error",
            "no-fallthrough": "error",
            "no-obj-calls": "error",
            "no-compare-neg-zero": "error",
            "use-isnan": "error",
            "valid-typeof": "error",
            // 该规则对「await 之后再赋值」一律报错，在串行 async 流程里是著名误报，
            // 本仓库 17 处命中全是这种写法，故关闭。
            "require-atomic-updates": "off",
            "no-async-promise-executor": "error",
            "no-misleading-character-class": "error",
            "no-prototype-builtins": "error",
            "no-useless-catch": "error",
            "no-with": "error",
            "no-debugger": "error",
            "no-eval": "error",
            "no-implied-eval": "error",
            "no-new-func": "error",
            "no-script-url": "error",
            "no-sequences": "error",
            "no-throw-literal": "error",
            "no-unmodified-loop-condition": "error",
            "no-unused-private-class-members": "error",
            "no-useless-backreference": "error",
            "no-useless-escape": "warn",
            "no-control-regex": "warn",
            "no-empty": ["warn", { allowEmptyCatch: true }],

            // —— 可疑但不必阻断：先 warn 观察，稳定后再考虑提级 ——
            "no-unused-vars": [
                "warn",
                {
                    args: "after-used",
                    argsIgnorePattern: "^_",
                    varsIgnorePattern: "^_",
                    caughtErrors: "none",
                    ignoreRestSiblings: true,
                },
            ],
            "no-shadow-restricted-names": "warn",
            "no-param-reassign": "off",
            "no-console": "off",

            // —— 明确关掉：本仓库有意使用的写法 ——
            // 测试里用 new Function 构造场景代码，是刻意的沙箱用法
            "no-new-func": "off",
        },
    },
    {
        // 测试与脚本：允许更松的写法
        files: ["tests/**/*.js", "tests/**/*.mjs", "scripts/**/*.mjs", "examples/**/*.mjs"],
        rules: {
            "no-unused-vars": "off",
            "no-undef": "off",
        },
    },
];
