import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

test("a failed online dump never stops the app or rotates the last good copy", () => {
  const root = mkdtempSync(join(tmpdir(), "context-backup-"));
  try {
    const dir = join(root, "snapshots");
    const old = join(dir, "context-20251231T000000Z-12345678");
    mkdirSync(old, { recursive: true });
    writeFileSync(join(old, "SHA256SUMS"), "previous");
    writeFileSync(
      join(root, "docker"),
      `#!/usr/bin/env bash
case "$*" in
  *"ps --status running"*) echo app ;;
  *"stop app"|*"start app") echo downtime >> "$TRACE"; exit 2 ;;
  *"mktemp -d"*) echo /tmp/context.12345678 ;;
  *"exec psql"*) echo dump >> "$TRACE"; cat >/dev/null; echo partial; exit 1 ;;
  *"rmdir"*) exit 0 ;;
  *) exit 2 ;;
esac
`,
      { mode: 0o700 },
    );
    const trace = join(root, "trace");
    const env = {
      ...process.env,
      BACKUP_DIR: dir,
      BACKUP_KEEP: "1",
      TRACE: trace,
      PATH: root + ":" + process.env.PATH,
    };
    const run = () => spawnSync("bash", ["scripts/backup.sh"], { env });
    expect(run().status).toBe(1);
    expect(readFileSync(trace, "utf8")).toBe("dump\n");
    expect(readdirSync(dir)).toEqual(["context-20251231T000000Z-12345678"]);
    expect(readFileSync(join(old, "SHA256SUMS"), "utf8")).toBe("previous");
    mkdirSync(join(dir, ".context-lock"));
    expect(run().status).toBe(1);
    expect(readFileSync(trace, "utf8")).toBe("dump\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("archive pins exactly the originals in the manifest and fails on missing or truncated files", () => {
  const root = mkdtempSync(join(tmpdir(), "context-uploads-"));
  const id = crypto.randomUUID();
  const newer = crypto.randomUUID();
  const run = (input: string) =>
    spawnSync("node", ["scripts/archive-uploads.mjs"], { env: { ...process.env, UPLOADS_DIR: root }, input });
  try {
    writeFileSync(join(root, id), "original");
    writeFileSync(join(root, newer), "new");
    const result = run(id + "\t8\n");
    expect(result.status).toBe(0);
    const list = spawnSync("tar", ["-tf", "-"], { input: result.stdout });
    expect(list.status).toBe(0);
    expect(list.stdout.toString()).toContain(id);
    expect(list.stdout.toString()).not.toContain(newer);
    for (const manifest of [id + "\t9\n", crypto.randomUUID() + "\t3\n", "../file\t4\n"]) {
      const failed = run(manifest);
      expect(failed.status).not.toBe(0);
      expect(failed.stdout.byteLength).toBe(0);
    }
    expect(readdirSync(root).sort()).toEqual([id, newer].sort());
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
