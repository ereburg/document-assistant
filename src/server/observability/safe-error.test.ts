import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "bun:test";
import { safeErrorFields } from "./safe-error";

describe("safeErrorFields", () => {
  it("keeps a short name and message and drops the error object", () => {
    const error = Object.assign(new Error("postgres://user:pass@db/app failed\n    at secret stack"), {
      name: "QueryError",
      document: "паспорт 1234",
    });
    const fields = safeErrorFields(error);
    expect(fields).toEqual({ errorName: "QueryError", errorMessage: "postgres://*** failed" });
    expect(JSON.stringify(fields)).not.toContain("паспорт");
    expect(JSON.stringify(fields)).not.toContain("stack");
  });

  it("redacts labeled secrets on the first line only", () => {
    expect(safeErrorFields(new Error("provider rejected api_key=sk-live token=abc"))).toEqual({
      errorName: "Error",
      errorMessage: "provider rejected api_key=*** token=***",
    });
  });
});

describe("error logs", () => {
  it("does not pass a raw error object to the logger", () => {
    const files = walk("src").filter(
      (file) => /\.(ts|tsx)$/.test(file) && !file.endsWith("safe-error.test.ts"),
    );
    const offenders = files.filter((file) =>
      /logger\.error\(\s*\{[^}]*\berr\b/.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});

function walk(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const full = path.join(directory, entry);
    if (statSync(full).isDirectory()) return walk(full);
    return [full];
  });
}
