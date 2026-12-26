import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
