// 测试专用网络与进程生命周期辅助工具：
//   1) 端口探测/占用自动销毁入站连接，避免本机外部端口扫描器挂死 net.Server.close()；
//   2) HTTP mock 服务使用随机路径命名空间前缀，屏蔽未带前缀的外部 GET / 噪声；
//   3) 子进程停止等待真正退出后再删临时目录，规避 Windows 文件句柄 EBUSY/EPERM。
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const TRANSIENT_RM_CODES = new Set(["EBUSY", "EPERM", "EACCES", "ENOTEMPTY"]);

function sleepSync(ms) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export function closeServer(server) {
    if (!server) return Promise.resolve();
    server.closeAllConnections?.();
    if (typeof server.listening === "boolean" && !server.listening) return Promise.resolve();
    return new Promise((resolve) => {
        try {
            server.close(() => resolve());
        } catch {
            resolve();
        }
    });
}

export async function freePort(host = "127.0.0.1") {
    const sockets = new Set();
    const server = net.createServer((socket) => {
        sockets.add(socket);
        socket.once("close", () => sockets.delete(socket));
        socket.destroy();
    });
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, host, resolve);
    });
    const port = server.address().port;
    await new Promise((resolve) => {
        server.close(() => resolve());
        for (const socket of sockets) socket.destroy();
    });
    return port;
}

export async function occupyPort(port = 0, host = "127.0.0.1") {
    const sockets = new Set();
    const server = net.createServer((socket) => {
        sockets.add(socket);
        socket.once("close", () => sockets.delete(socket));
        socket.destroy();
    });
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, resolve);
    });
    return {
        port: server.address().port,
        server,
        release: () => new Promise((resolve) => {
            server.close(() => resolve());
            for (const socket of sockets) socket.destroy();
        })
    };
}

export async function stopChild(child, timeoutMs = 3000) {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const exited = new Promise((resolve) => child.once("exit", resolve));
    try {
        child.kill();
    } catch {
        return;
    }
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
    if (child.exitCode === null && child.signalCode === null) {
        try {
            child.kill("SIGKILL");
        } catch {
            return;
        }
        await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
    }
}

export function removeDirSafe(dir) {
    if (!dir) return;
    const maxAttempts = 5;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
            fs.rmSync(dir, { recursive: true, force: true });
            return;
        } catch (error) {
            if (!TRANSIENT_RM_CODES.has(error?.code) || attempt === maxAttempts) {
                throw error;
            }
            sleepSync(40 * attempt);
        }
    }
}

export function createTempHome(prefix = "scenario-test-home-") {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    process.once("exit", () => {
        try {
            fs.rmSync(dir, { recursive: true, force: true });
        } catch {
            // 进程退出兜底清理，失败不阻断退出码
        }
    });
    return dir;
}

// 为本地回环 mock 服务生成独立路径命名空间：
// 仅命中该前缀的请求才属于当前用例（剥离前缀后交由原路由），
// 未带前缀的本机第三方端口探测（如 GET /）直接返回 404，不污染 hits/received/maxInFlight。
export function createRequestScope() {
    const prefix = `/__test-${crypto.randomBytes(4).toString("hex")}`;
    return {
        prefix,
        baseUrl(port, protocol = "http") {
            return `${protocol}://127.0.0.1:${port}${prefix}`;
        },
        strip(rawUrl) {
            const parsed = new URL(rawUrl || "/", "http://127.0.0.1");
            if (parsed.pathname !== prefix && !parsed.pathname.startsWith(`${prefix}/`)) {
                return null;
            }
            const pathname = parsed.pathname.slice(prefix.length) || "/";
            return {
                pathname,
                url: `${pathname}${parsed.search}`,
                searchParams: parsed.searchParams
            };
        }
    };
}
