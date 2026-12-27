// Windows / 本机并发稳定性回归测试：
//   1) 裸 TCP 端口占用/探测遇入站连接不挂死（防 C11 120s server.close() 超时回归）
//   2) 测试 mock 服务命名空间隔离外部 GET / 探测流量，不污染 hits/maxInFlight/counters
//   3) 项目登记并发写入与端口分配保持一致且不损坏 projects.json
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { ensureProject, isPortFree, projectFromConfig, readRegistry, setDefaultPort } from "../src/project-registry.js";
import { startService } from "./fixtures/comprehensive/test-service.mjs";
import { freePort, occupyPort, removeDirSafe } from "./fixtures/http-test-utils.mjs";

function withTimeout(promise, ms, message) {
    let timer;
    return Promise.race([
        promise.finally(() => clearTimeout(timer)),
        new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(message)), ms);
        })
    ]);
}

test("回归：occupyPort 收到外部挂起 TCP 连接时 release() 立即释放且不超时", async () => {
    const held = await occupyPort(0);
    const clients = [];
    try {
        // 模拟本机端口探测器连上监听端口后保持连接不主动关闭
        for (let i = 0; i < 3; i += 1) {
            const client = net.createConnection({ host: "127.0.0.1", port: held.port });
            client.on("error", () => { /* 服务端主动 destroy 产生的 ECONNRESET 属预期 */ });
            clients.push(client);
        }
        await new Promise((resolve) => setTimeout(resolve, 60));

        // 历史缺陷：裸 net.createServer() 不销毁入站 socket，server.close() 会挂死至 120s 超时
        await withTimeout(held.release(), 2000, "occupyPort.release() 不得被外部挂起连接阻塞");
        assert.equal(await isPortFree(held.port), true, "release() 完成后端口必须立刻可复用");
    } finally {
        for (const client of clients) client.destroy();
    }
});

test("回归：isPortFree 面对连续高频探测连接能快速完成且不挂死", async () => {
    const port = await freePort();
    // 高频向目标端口发起 TCP 连接，覆盖 listen→close 窗口内有连接抵达的场景
    let probing = true;
    const probeSockets = new Set();
    const pump = setInterval(() => {
        if (!probing) return;
        const socket = net.createConnection({ host: "127.0.0.1", port });
        probeSockets.add(socket);
        socket.once("close", () => probeSockets.delete(socket));
        socket.on("error", () => { /* 端口未监听或已被服务端 destroy 均属预期 */ });
    }, 5);
    try {
        for (let i = 0; i < 15; i += 1) {
            const available = await withTimeout(
                isPortFree(port),
                2000,
                `isPortFree 第 ${i + 1} 轮被外部入站连接挂死`
            );
            assert.equal(available, true, "空闲端口探测必须返回 true");
        }
    } finally {
        probing = false;
        clearInterval(pump);
        for (const socket of probeSockets) socket.destroy();
    }
});

test("回归：startService 屏蔽未带命名空间前缀的外部 GET / 探测，不污染 hits/maxInFlight/counters", async () => {
    const service = await startService();
    try {
        // 模拟本机第三方端口探测器直接请求根路径与常见探活路径
        const probeRoot = await fetch(`http://127.0.0.1:${service.port}/`);
        const probeHealth = await fetch(`http://127.0.0.1:${service.port}/health`);
        const probeFlaky = await fetch(`http://127.0.0.1:${service.port}/flaky?key=iso&failures=1`);
        assert.equal(probeRoot.status, 404);
        assert.equal(probeHealth.status, 404);
        assert.equal(probeFlaky.status, 404);
        assert.equal(service.hits.length, 0, "外部无前缀探测不得计入 hits");
        assert.equal(service.maxInFlight, 0, "外部无前缀探测不得影响 maxInFlight");

        // 经 service.baseUrl 发出的真实请求正常命中并剥离前缀（含根路径 /）
        const scopedRoot = await fetch(`${service.baseUrl}/`);
        assert.equal(scopedRoot.status, 404);
        const scopedHealth = await fetch(`${service.baseUrl}/health`);
        assert.equal(scopedHealth.status, 200);
        assert.deepEqual(service.hits.map((hit) => hit.path), ["/", "/health"]);

        // 外部对 /flaky 的探测不得消耗内部重试计数器
        const firstAttempt = await fetch(`${service.baseUrl}/flaky?key=iso&failures=1`);
        assert.equal(firstAttempt.status, 500, "首次业务请求仍应是 attempt=1 失败");
        assert.equal((await firstAttempt.json()).attempt, 1);
    } finally {
        await service.close();
    }
});

test("回归：同 home 并发 ensureProject 经锁协调不损坏登记文件且端口互不冲突", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "scenario-test-win-stab-"));
    const home = path.join(root, "home");
    try {
        const startPort = await freePort();
        setDefaultPort(startPort, home);
        const projects = Array.from({ length: 6 }, (_, index) => {
            const dir = path.join(root, `proj-${index}`, "scenario-test");
            fs.mkdirSync(dir, { recursive: true });
            const configPath = path.join(dir, "scenario.config.js");
            fs.writeFileSync(configPath, "ScenarioTest.registerConfig(ScenarioTest.defineConfig({ baseUrl: 'http://127.0.0.1:1', scenarios: [] }));\n", "utf8");
            return projectFromConfig(configPath);
        });

        const results = await Promise.all(projects.map((project) => ensureProject(project, { home })));
        const ports = results.map((item) => item.entry.port);
        assert.equal(new Set(ports).size, projects.length, `并发登记不得分配重复端口: ${ports.join(", ")}`);
        const saved = readRegistry(home);
        assert.equal(Object.keys(saved.projects).length, projects.length, "projects.json 必须完整保存全部并发项目");
    } finally {
        removeDirSafe(root);
    }
});
