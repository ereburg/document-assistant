import { currentRequestId, requestFields, withRequest } from "./request-context";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "bun:test";
import { safeErrorFields } from "./safe-error";

describe("safeErrorFields", () => {
  it("keeps known categories without messages, stack, documents or credentials", () => {
    const error = Object.assign(new Error("postgres://user:pass@db/app failed token=abc\nstack"), {
      name: "QueryError",
      document: "паспорт 1234",
      code: "ECONNREFUSED",
    });
    expect(safeErrorFields(error)).toEqual({ errorName: "QueryError", errorCode: "ECONNREFUSED" });
    error.name = "Bearer sk-private";
    error.code = "паспорт";
    expect(safeErrorFields(error)).toEqual({ errorName: "Error" });
    expect(safeErrorFields("provider rejected api_key=sk-live token=abc")).toEqual({ errorName: "Error" });
  });
  it("only reports route group, response status and duration", async () => {
    const req = new Request("http://local/api/documents/private.pdf?token=private", {
      headers: { "x-request-id": "private", authorization: "Bearer private" },
    });
    expect(requestFields(req, 429, 1500.4)).toEqual({ group: "documents", status: 429, latencyMs: 1500 });
    expect(requestFields(new Request("http://local/api/private"), 500, 10).group).toBe("other");
    const ids = await Promise.all(
      [1, 2].map(() => withRequest(req, async () => new Response(currentRequestId())).then((r) => r.text())),
    );
    expect(new Set(ids).size).toBe(2);
    expect(ids.join("")).not.toContain("private");
    expect(currentRequestId()).toBeUndefined();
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
