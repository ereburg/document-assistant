import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Keep Bun's global fetch extensions out of the application's DOM types.
declare const Bun: { YAML: { parse(text: string): unknown } };

test("static artifacts require manual activation and a successful rehearsal", () => {
  const source = readFileSync(".github/workflows/hosting.yml", "utf8");
  const workflow = Bun.YAML.parse(source) as {
    on: unknown;
    permissions: unknown;
    jobs: { package: { if: string; steps: { run?: string; uses?: string; with?: { path?: string } }[] } };
  };
  expect(workflow.on).toEqual({ workflow_dispatch: null });
  expect(workflow.permissions).toEqual({ contents: "read" });
  expect(Object.keys(workflow.jobs)).toEqual(["package"]);
  const job = workflow.jobs.package;
  expect(job.if).toBe("github.ref == 'refs/heads/main'");
  const checked = job.steps.findIndex((step) => step.run === "bun run check:hosting");
  expect(checked).toBeGreaterThan(0);
  const uploads = job.steps.filter((step) => step.uses?.startsWith("actions/upload-artifact@"));
  expect(uploads.map((step) => step.with?.path)).toEqual([
    ".cache/hosting/web/",
    ".cache/hosting/storybook/",
  ]);
  for (const step of uploads) expect(job.steps.indexOf(step)).toBeGreaterThan(checked);
  expect(source).not.toContain("secrets.");
});

test("hosting packages exclude unrelated files, stale output and unverified PDFs", () => {
  const cwd = mkdtempSync(join(tmpdir(), "context-pack-"));
  const write = (file: string, value: string) => writeFileSync(join(cwd, file), value);
  try {
    for (const dir of ["hosting", ".cache/browser", ".cache/storybook", "eval/demo"])
      mkdirSync(join(cwd, dir), { recursive: true });
    for (const name of ["web", "storybook"])
      write("hosting/" + name + ".headers", "/*\n  X-Frame-Options: DENY");
    write(".cache/storybook/index.html", "catalog");
    write(".cache/browser/index.html", "web");
    write("eval/demo/results.pdf", "verified");
    write(".cache/browser/example.pdf", "verified");
    write(".env", "private");
    const run = () => spawnSync("node", [resolve("scripts/package-hosting.mjs")], { cwd, encoding: "utf8" });
    expect(run().status).toBe(0);
    const web = ".cache/hosting/web/site/";
    write(web + "stale.txt", "stale");
    expect(run().status).toBe(0);
    expect(readFileSync(join(cwd, web + "index.html"), "utf8")).toBe("web");
    expect(readFileSync(join(cwd, ".cache/hosting/storybook/site/index.html"), "utf8")).toBe("catalog");
    expect(() => readFileSync(join(cwd, web + "stale.txt"))).toThrow();
    for (const file of [".cache/browser/data.bin", ".cache/storybook/extra.js"]) {
      const marker = "sk-or-v1-" + "x".repeat(32);
      write(file, marker);
      const result = run();
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("Private data in");
      expect(result.stderr).not.toContain(marker);
      rmSync(join(cwd, file));
    }
    for (const file of ["other.pdf", ".env", "config.map", "example.pdf"]) {
      write(".cache/browser/" + file, "sensitive fixture");
      const result = run();
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(file);
      expect(result.stderr).not.toContain("sensitive fixture");
      rmSync(join(cwd, ".cache/browser", file));
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
