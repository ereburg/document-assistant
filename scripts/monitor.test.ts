import { test, expect } from "bun:test";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspectService, inspectBackups, notifyChanges } from "./monitor";

test("requires both a healthy PostgreSQL database and a ready demo", async () => {
  const ready = { engine: "postgres", vector: true, ok: true, demo: "ready" };
  expect(await inspectService("https://example.test", async () => Response.json(ready))).toEqual([]);
  expect(
    await inspectService("https://example.test", async () => Response.json({ ...ready, demo: "incomplete" })),
  ).toEqual(["ready"]);
  expect(
    await inspectService("https://example.test", async () => {
      throw Error("network");
    }),
  ).toEqual(["health", "ready"]);
});

test("alerts on missing or stale backups and reports recovery once", async () => {
  const root = await mkdtemp(join(tmpdir(), "context-monitor-"));
  try {
    expect(await inspectBackups(root)).toEqual(["backup-missing"]);
    const fixture = join(root, "context-20261201T040500Z-12345678");
    await mkdir(fixture);
    for (const name of ["files.tar", "db.dump", "SHA256SUMS"]) await writeFile(join(fixture, name), "sample");
    expect(await inspectBackups(root)).toEqual([]);
    expect(await inspectBackups(root, Date.now() + 31 * 3600000)).toEqual(["backup-stale"]);
    const state = join(root, "state");
    const calls: string[] = [];
    const send = (issues: string[]) =>
      notifyChanges(issues, state, "https://example.test", async (_, options) => {
        calls.push(JSON.parse(String(options?.body)).status);
        return Response.json({});
      });
    await expect(
      notifyChanges(
        ["health"],
        state,
        "https://example.test",
        async () => new Response(null, { status: 503 }),
      ),
    ).rejects.toThrow();
    await send(["health"]);
    await send(["health"]);
    await send([]);
    await send([]);
    expect(calls).toEqual(["health", "ok"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
