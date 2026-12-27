import { test, expect } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

test("static catalog audit rejects incomplete builds, private files and bundled credentials", () => {
  const cwd = mkdtempSync(join(tmpdir(), "catalog-audit-"));
  try {
    const root = join(cwd, ".cache/storybook");
    mkdirSync(root, { recursive: true });
    const run = () => spawnSync("node", [resolve("scripts/audit-storybook.mjs")], { cwd, encoding: "utf8" });
    expect(run().status).toBe(1);
    for (const name of ["index.html", "iframe.html", "index.json"]) writeFileSync(join(root, name), "{}");
    expect(run().status).toBe(0);
    for (const [name, value] of [
      [".env.local", "test"],
      ["project.json", "{}"],
      ["hidden.map", "{}"],
      ["demo.js", "context-build-only-secret-marker"],
      ["demo.js", "sk-or-v1-" + "x".repeat(32)],
      ["demo.js", "postgres://user:pass@db/test"],
    ]) {
      const file = join(root, name);
      writeFileSync(file, value);
      const result = run();
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(name);
      expect(result.stderr).not.toContain(value);
      rmSync(file);
    }
    symlinkSync("index.html", join(root, "link.html"));
    expect(run().status).toBe(1);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
