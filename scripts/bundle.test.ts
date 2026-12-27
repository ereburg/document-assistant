import { it, expect } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";

it("requires a build and checks both individual and aggregate compressed sizes", () => {
  const cwd = mkdtempSync(join(tmpdir(), "context-bundle-"));
  try {
    const dir = join(cwd, ".next/static");
    mkdirSync(dir, { recursive: true });
    const run = () => spawnSync("node", [resolve("scripts/audit-bundle.mjs")], { cwd }).status;
    expect(run()).toBe(1);
    const chunk = join(dir, "entry.js");
    writeFileSync(chunk, "http://127.0.0.1:39117/v1");
    expect(run()).toBe(1);
    writeFileSync(chunk, "a".repeat(900000));
    expect(run()).toBe(0);
    const html = join(cwd, ".next/server/app");
    mkdirSync(html, { recursive: true });
    const output = join(html, "chat.rsc");
    writeFileSync(output, "context-build-only-secret-marker");
    expect(run()).toBe(1);
    writeFileSync(output, "clean");
    expect(run()).toBe(0);
    writeFileSync(chunk, "context-build-only-secret-marker");
    expect(run()).toBe(1);
    writeFileSync(chunk, randomBytes(180000).toString("base64"));
    expect(run()).toBe(1);
    writeFileSync(chunk, "");
    for (let i = 0; i < 5; i++) writeFileSync(join(dir, i + ".css"), randomBytes(141000).toString("base64"));
    expect(run()).toBe(1);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
