import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { createConnection } from "node:net";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const host = "127.0.0.1";
const app = "http://" + host + ":3190";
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
    NEXT_TELEMETRY_DISABLED: "1",
    DATABASE_URL: "postgres://postgres@127.0.0.1:55471/context",
    CONTEXT_LOCAL_QWEN: "1",
    BETTER_AUTH_URL: app,
    UPLOADS_DIR: resolve("data/transfer/context-files"),
    OPENROUTER_API_KEY: "",
    LEAD_WEBHOOK_URL: "",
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
  if (await occupied(3190)) {
    if (reuse && (await checkApp())) return console.log("Сервисы уже доступны", app);
    throw new Error("Порт 3190 занят. Остановите предыдущий сервер.");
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

  mkdirSync("data/transfer", { recursive: true, mode: 0o700 });
  function secret(file: string) {
    const path = "data/transfer/" + file;
    if (!existsSync(path)) writeFileSync(path, randomBytes(32).toString("hex"), { mode: 0o600, flag: "wx" });
    return readFileSync(path, "utf8").trim();
  }
  const password = secret("key");
  Object.assign(env, { BETTER_AUTH_SECRET: secret("auth"), ENCRYPTION_KEY: secret("encryption") });
  const dbName = existsSync("data/transfer/container")
    ? readFileSync("data/transfer/container", "utf8").trim()
    : "context-v2-local";
  if (!/^[a-z0-9-]+$/.test(dbName)) throw Error("Некорректное имя локального контейнера");
  const docker = (...args: string[]) =>
    execFileSync("docker", args, {
      encoding: "utf8",
      env: { ...process.env, POSTGRES_PASSWORD: password },
    }).trim();
  const existing = docker("ps", "-a", "--filter", "name=^/" + dbName + "$", "--format", "{{.Names}}");
  const dbRunning = existing && docker("inspect", "-f", "{{.State.Running}}", dbName) === "true";
  try {
    if (!existing)
      docker(
        "run",
        "-d",
        "--name",
        dbName,
        "-p",
        "127.0.0.1::5432",
        "-e",
        "POSTGRES_PASSWORD",
        "-e",
        "POSTGRES_DB=context",
        "-v",
        dbName + ":/var/lib/postgresql/data",
        "pgvector/pgvector:pg17",
      );
    else if (!dbRunning) docker("start", dbName);
    await waitFor("PostgreSQL", async () => {
      try {
        return docker(
          "exec",
          dbName,
          "pg_isready",
          "-h",
          "127.0.0.1",
          "-U",
          "postgres",
          "-d",
          "context",
        ).includes("accepting connections");
      } catch {
        return false;
      }
    });
    const address = docker("port", dbName, "5432");
    if (!/^127[.]0[.]0[.]1:[0-9]+$/.test(address)) throw Error("Ожидался локальный PostgreSQL");
    env.DATABASE_URL = "postgres://postgres:" + encodeURIComponent(password) + "@" + address + "/context";
    execFileSync(
      process.execPath,
      ["--experimental-strip-types", "--import", "./scripts/register-alias.mjs", "scripts/migrate.ts"],
      { env, stdio: "inherit" },
    );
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
    start(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-H", host, "-p", "3190"]);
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
    if (!dbRunning) docker("stop", dbName);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
