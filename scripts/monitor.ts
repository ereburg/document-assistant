import { readdir, stat, statfs, readFile, writeFile, rename } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

function endpoint(value: string) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password) throw Error("HTTPS endpoint required");
  return url;
}

export async function inspectService(origin: string, request: typeof fetch = fetch) {
  const issues: string[] = [];
  for (const path of ["health", "ready"]) {
    try {
      const response = await request(new URL("/api/" + path, endpoint(origin)), {
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      const status = await response.json();
      if (
        !response.ok ||
        !status.ok ||
        status.engine !== "postgres" ||
        !status.vector ||
        (path === "ready" && status.demo !== "ready")
      )
        issues.push(path);
    } catch {
      issues.push(path);
    }
  }
  return issues;
}

export async function inspectBackups(dir: string, now = Date.now()) {
  const names = (await readdir(dir)).filter((n) => /^context-\d{8}T\d{6}Z-[a-f0-9]{8}$/.test(n)).sort();
  const last = names.at(-1);
  if (!last) return ["backup-missing"];
  const files = await Promise.all(
    ["SHA256SUMS", "db.dump", "files.tar"].map((n) => stat(join(dir, last, n))),
  );
  if (files.some((f) => !f.isFile() || !f.size)) return ["backup-empty"];
  return now - files[0].mtimeMs > 30 * 3600000 ? ["backup-stale"] : [];
}

export async function notifyChanges(
  issues: string[],
  file: string,
  webhook: string,
  request: typeof fetch = fetch,
) {
  const current = issues.join(",") || "ok";
  const previous = await readFile(file, "utf8").catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") return "ok";
    throw err;
  });
  if (current === previous) return;
  const response = await request(endpoint(webhook), {
    method: "POST",
    headers: { "content-type": "application/json" },
    redirect: "error",
    body: JSON.stringify({ service: "context", status: current }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error("notification failed");
  const temp = file + "." + process.pid;
  await writeFile(temp, current, { mode: 0o600 });
  await rename(temp, file);
}

async function main() {
  const { MONITOR_URL, BACKUP_DIR, DISK_PATH, ALERT_WEBHOOK, MONITOR_STATE } = process.env;
  if (!MONITOR_URL) throw Error("Set MONITOR_URL");
  const issues = await inspectService(MONITOR_URL);
  if (BACKUP_DIR) {
    try {
      issues.push(...(await inspectBackups(BACKUP_DIR)));
    } catch {
      issues.push("backup-unreadable");
    }
  }
  if (DISK_PATH) {
    try {
      const disk = await statfs(DISK_PATH);
      if (!disk.blocks || disk.bavail / disk.blocks < 0.1) issues.push("disk-space");
    } catch {
      issues.push("disk-unreadable");
    }
  }
  if (issues.length) {
    process.exitCode = 1;
    console.error("context monitor", issues.join(","));
  }
  if (ALERT_WEBHOOK) {
    if (!MONITOR_STATE) throw Error("Set MONITOR_STATE");
    await notifyChanges(issues, MONITOR_STATE, ALERT_WEBHOOK);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(() => {
    console.error("Monitor configuration or notification failure");
    process.exitCode = 2;
  });
}
