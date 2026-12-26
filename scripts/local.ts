import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { createConnection } from "node:net";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const host = "127.0.0.1";
const app = "http://" + host + ":3000";
const model = "http://" + host + ":8000";
const qwen = "unsloth/Qwen4-35B-A3B-GGUF:UD-Q4_K_M";

function entries(dir: string) {
  return existsSync(dir) ? readdirSync(dir).sort((a, b) => b.localeCompare(a, "en", { numeric: true })) : [];
}

export function localModel(home: string, env: Record<string, string | undefined>) {
  const engines = join(home, ".lmstudio/extensions/backends");
  const engine = entries(engines)
    .filter((name) => name.startsWith("llama.cpp-"))
    .map((name) => join(engines, name, "llama-server"))
    .find((file) => existsSync(file));
  const snapshots = join(home, ".cache/huggingface/hub/models--unsloth--Qwen4-35B-A3B-GGUF/snapshots");
  const weights =
    env.LOCAL_GGUF ||
    entries(snapshots)
      .map((hash) => join(snapshots, hash, "UD-Q4_K_M/Qwen4-35B-A3B-UD-Q4_K_M-00001-of-00002.gguf"))
      .find((file) => existsSync(file) && existsSync(file.replace("00001-of-", "00002-of-")));
  if (!weights || !existsSync(weights))
    throw new Error("Не найден GGUF. Укажите LOCAL_GGUF в .env (для модели из частей — первый файл).");
  return {
    binary: env.LOCAL_LLAMA_SERVER || engine || "llama-server",
    weights,
    alias: env.LOCAL_GGUF ? env.LOCAL_MODEL_ALIAS || "local-gguf" : qwen,
  };
}

export function localEnv(env: Record<string, string | undefined>, alias: string) {
  // Always migrate the local Compose database, even in a shell configured for deployment.
  return {
    ...env,
    NODE_ENV: "development" as const,
    DATABASE_URL: "postgres://assistant:assistant@127.0.0.1:5432/assistant",
    LLM_PROVIDER: "openai-compatible",
    OPENAI_COMPATIBLE_BASE_URL: model + "/v1",
    OPENAI_COMPATIBLE_MODEL: alias,
    OPENAI_COMPATIBLE_API_KEY: "local",
    EMBEDDING_PROVIDER: "local",
  };
}

function occupied(port: number) {
  return new Promise<boolean>((done) => {
    const socket = createConnection({ host, port });
    socket.once("connect", () => {
      socket.destroy();
      done(true);
    });
    socket.once("error", () => done(false));
  });
}

async function healthy(url: string, alias?: string) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(3000), redirect: "error" });
    if (!response.ok) return false;
    const body = await response.json();
    if (alias) return body.data?.some((m: { id: string }) => m.id === alias);
    return url === app + "/api/health" ? body.ok && body.vector : body.status === "ok";
  } catch {
    return false;
  }
}

async function main() {
  const { binary, weights, alias } = localModel(homedir(), process.env);
  const env = localEnv(process.env, alias);
  const checkModel = async () =>
    (await healthy(model + "/health")) && (await healthy(model + "/v1/models", alias));
  const checkApp = () => healthy(app + "/api/health");
  const reuse = await occupied(8000);
  if (reuse && !(await checkModel()))
    throw new Error("Порт 8000 занят. Проверьте готовность модели " + alias);
  if (await occupied(3000)) {
    if (reuse && (await checkApp())) return console.log("Сервисы уже доступны", app);
    throw new Error("Порт 3000 занят. Остановите предыдущий сервер.");
  }

  const children = new Set<ChildProcess>();
  const stop = new AbortController();
  const interrupt = () => stop.abort();
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);

  function start(command: string, args: string[]) {
    stop.signal.throwIfAborted();
    const child = spawn(command, args, { env, stdio: "inherit", detached: true });
    children.add(child);
    child.once("error", (err) => stop.abort(err));
    child.once("exit", (code, signal) => {
      children.delete(child);
      stop.abort(new Error(command + " завершился (" + (signal || code) + ")"));
    });
  }

  async function waitFor(name: string, check: () => Promise<boolean>) {
    const until = Date.now() + 180000;
    while (!(await check())) {
      if (Date.now() > until) throw new Error("Истекло время ожидания " + name);
      await sleep(750, undefined, { signal: stop.signal });
    }
    stop.signal.throwIfAborted();
    console.log(name, "готов");
  }

  const dbRunning = execFileSync("docker", ["compose", "ps", "--services", "--status", "running"], {
    encoding: "utf8",
  })
    .split("\n")
    .includes("db");
  try {
    execFileSync("docker", ["compose", "up", "-d", "--wait", "--wait-timeout", "90", "db"], {
      stdio: "inherit",
    });
    execFileSync(process.execPath, ["--experimental-strip-types", "scripts/migrate.ts"], {
      env,
      stdio: "inherit",
    });
    execFileSync(process.execPath, ["scripts/pdf-assets.mjs"], { stdio: "inherit" });
    if (!reuse) {
      console.log("Загружаю", alias);
      start(binary, [
        "-m",
        weights,
        "--alias",
        alias,
        "--host",
        host,
        "--port",
        "8000",
        "-c",
        "8192",
        "-np",
        "1",
        "--reasoning",
        "off",
      ]);
    }
    start(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-H", host, "-p", "3000"]);
    await Promise.all([waitFor("Next.js", checkApp), waitFor("Сервер модели", checkModel)]);
    console.log("Контекст готов", app, "· Ctrl+C для остановки");
    if (!stop.signal.aborted)
      await new Promise<void>((done) => stop.signal.addEventListener("abort", () => done(), { once: true }));
    stop.signal.throwIfAborted();
  } catch (error) {
    if (!stop.signal.aborted) throw error;
    if (stop.signal.reason.name !== "AbortError") throw stop.signal.reason;
  } finally {
    interrupt();
    for (const child of children) if (child.pid) process.kill(-child.pid, "SIGTERM");
    for (let i = 0; children.size && i < 100; i++) await sleep(100);
    for (const child of children) if (child.pid) process.kill(-child.pid, "SIGKILL");
    if (!dbRunning) execFileSync("docker", ["compose", "stop", "db"], { stdio: "inherit" });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
