import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, it } from "bun:test";

it("keeps the previous benchmark when semantic embeddings are disabled", () => {
  const before = readFileSync("eval/results.md", "utf8");
  const output = execFileSync(
    "node",
    ["--experimental-strip-types", "--import", "./scripts/register-alias.mjs", "scripts/eval.ts"],
    { encoding: "utf8", env: { ...process.env, EMBEDDING_PROVIDER: "local", DATABASE_URL: "" } },
  );
  expect(output).toContain("Пропуск");
  expect(readFileSync("eval/results.md", "utf8")).toBe(before);
});
