import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

test("a failed dump restarts the writer and preserves the last good copy", () => {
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
  *"stop app") echo stop >> "$TRACE" ;;
  *"pg_dump"*) echo partial; exit 1 ;;
  *"start app") echo start >> "$TRACE" ;;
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
    expect(readFileSync(trace, "utf8")).toBe("stop\nstart\n");
    expect(readdirSync(dir)).toEqual(["context-20251231T000000Z-12345678"]);
    expect(readFileSync(join(old, "SHA256SUMS"), "utf8")).toBe("previous");
    mkdirSync(join(dir, ".context-lock"));
    expect(run().status).toBe(1);
    expect(readFileSync(trace, "utf8")).toBe("stop\nstart\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
