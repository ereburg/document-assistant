import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, mock } from "bun:test";

// Next resolves this marker at build time. Only Bun Test gets a no-op module.
mock.module("server-only", () => ({}));

delete process.env.DATABASE_URL;
for (const name of Object.keys(process.env)) {
  if (name.startsWith("OPENROUTER_")) delete process.env[name];
}
process.env.DA_PGLITE_DIR = "memory://";
const uploads = mkdtempSync(join(tmpdir(), "context-unit-"));
process.env.UPLOADS_DIR = uploads;
afterAll(() => rmSync(uploads, { recursive: true, force: true }));
