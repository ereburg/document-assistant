import { spawnSync } from "node:child_process";
import { copyFileSync, symlinkSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "bun:test";

it("reports Hooks, compiler and accessibility violations through Oxlint", () => {
  const temp = mkdtempSync(join(tmpdir(), "context-lint-"));
  try {
    const file = join(temp, "invalid.tsx");
    writeFileSync(
      file,
      `
      import { useEffect, useState } from "react";
      import Image from "next/image";
      export function Invalid({ active }) {
        if (active) useState(0);
        useEffect(() => console.log(active), []);
        return <div aria-bogus="yes"><Image src="/logo" />{Date.now()}</div>;
      }
    `,
    );
    const run = spawnSync(
      "node_modules/.bin/oxlint",
      ["--threads=1", "-c", ".oxlintrc.json", "-f", "json", file],
      { encoding: "utf8" },
    );
    expect(run.status, run.stderr).toBe(1);
    const { diagnostics } = JSON.parse(run.stdout);
    for (const [code, severity] of [
      ["hooks(rules-of-hooks)", "error"],
      ["hooks(purity)", "error"],
      ["hooks(exhaustive-deps)", "warning"],
      ["accessibility(aria-props)", "warning"],
      ["accessibility(alt-text)", "warning"],
    ]) {
      expect(diagnostics).toContainEqual(expect.objectContaining({ code, severity }));
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}, 20000);

it("checks relative, dynamic and aliased FSD imports with real Oxlint", () => {
  const temp = mkdtempSync(join(tmpdir(), "context-boundary-"));
  try {
    mkdirSync(join(temp, "scripts"));
    mkdirSync(join(temp, "src/app"), { recursive: true });
    copyFileSync(".oxlintrc.json", join(temp, ".oxlintrc.json"));
    copyFileSync("scripts/fsd.mjs", join(temp, "scripts/fsd.mjs"));
    symlinkSync(join(process.cwd(), "node_modules"), join(temp, "node_modules"), "dir");
    const dir = join(temp, "src/features/profile");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, "probe.ts");
    writeFileSync(
      file,
      [
        'import { bad } from "../../widgets/sidebar";',
        'export { x } from "@/features/settings";',
        'export const leak = import("@/server/db");',
        'export { user } from "@/entities/user";',
        'export { helper } from "./model";',
        'export { hidden } from "@/entities/document/model/contracts";',
        'export type { Wrong } from "../../entities/source/@x/chat-message";',
        "export { bad };",
      ].join("\n"),
    );
    const run = spawnSync(
      join(process.cwd(), "node_modules/.bin/oxlint"),
      ["--threads=1", "-f", "json", "src"],
      { cwd: temp, encoding: "utf8" },
    );
    const report = JSON.parse(run.stdout).diagnostics as {
      code: string;
      labels: { span: { line: number } }[];
    }[];
    expect(
      report
        .filter((r) => r.code === "fsd(dependencies)")
        .map((r) => r.labels[0].span.line)
        .sort(),
    ).toEqual([1, 2, 3, 6, 7]);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}, 20000);

it("isolates browser code and shared packages from the server with real Oxlint", () => {
  const temp = mkdtempSync(join(tmpdir(), "context-workspaces-"));
  try {
    mkdirSync(join(temp, "scripts"));
    copyFileSync(".oxlintrc.json", join(temp, ".oxlintrc.json"));
    copyFileSync("scripts/fsd.mjs", join(temp, "scripts/fsd.mjs"));
    symlinkSync(join(process.cwd(), "node_modules"), join(temp, "node_modules"), "dir");
    for (const folder of ["apps/browser", "packages/ui"]) {
      const dir = join(temp, folder);
      mkdirSync(dir, { recursive: true });
      copyFileSync(join(folder, "package.json"), join(dir, "package.json"));
      writeFileSync(
        join(dir, "probe.ts"),
        [
          'export { bad } from "../../src/server/db";',
          'export { secret } from "@/server/config";',
          'export const load = import("node:fs");',
          'export * from "next/navigation";',
          'export * from "server-only";',
          'export * from "@context/core/ocr";',
          'export * from "./local";',
        ].join("\n"),
      );
    }
    const run = spawnSync(
      join(process.cwd(), "node_modules/.bin/oxlint"),
      ["--threads=1", "-f", "json", "apps", "packages"],
      { cwd: temp, encoding: "utf8" },
    );
    expect(run.status, run.stderr).toBe(1);
    const diagnostics = JSON.parse(run.stdout).diagnostics as {
      code: string;
      filename: string;
      labels: { span: { line: number } }[];
    }[];
    for (const folder of ["apps/browser", "packages/ui"]) {
      expect(
        diagnostics
          .filter((d) => d.code === "fsd(workspace)" && d.filename.includes(folder))
          .map((d) => d.labels[0].span.line)
          .sort(),
      ).toEqual([1, 2, 3, 4, 5]);
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
