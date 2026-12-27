import { expect, it } from "bun:test";
import { resetEnvCache } from "@/server/config/env";
import { ensureDatabase } from "@/server/db/bootstrap";
import { DEMO_USER_ID } from "@/server/db/constants";
import { getPool } from "@/server/db/client";
import { retrieve } from "@/server/rag/retrieve";
import { embeddingModelId } from "@/server/llm/profiles";
import { enqueueDocument } from "./queue";
import { processDocument } from "./process";
import { inspectIndex, repairIndex } from "./repair-index";

it("keeps FTS on 429 and repairs only the missing vectors of one document without replacing citations", async () => {
  process.env.EMBEDDING_PROVIDER = "local";
  resetEnvCache();
  await ensureDatabase();
  const original = globalThis.fetch;
  let down = true;
  const id = crypto.randomUUID();
  try {
    process.env.OPENROUTER_API_KEY = "fixture";
    process.env.EMBEDDING_PROVIDER = "openai-compatible";
    resetEnvCache();
    globalThis.fetch = (async (_input: unknown, init: RequestInit) => {
      if (down) return new Response(null, { status: 429 });
      const { input } = JSON.parse(String(init.body));
      return Response.json({
        data: input.map(() => ({ embedding: Array(1024).fill(0.01) })),
        usage: { prompt_tokens: 11 },
      });
    }) as typeof fetch;
    await enqueueDocument(
      { id, userId: DEMO_USER_ID, title: "retry.md", mime: "text/markdown" },
      new TextEncoder().encode(
        "# Пропуск\n\nВыдача пропусков в кабинете 713.\n\n# Срок\n\nПродление на пять дней.",
      ),
    );
    await processDocument(id);
    const db = getPool();
    const list = async () =>
      (
        await db.query("select id,embedding::text as value from chunks where document_id=$1 order by idx", [
          id,
        ])
      ).rows;
    const before = await list();
    expect(before.length).toBeGreaterThan(1);
    expect((await inspectIndex(id)).missing).toBe(before.length);
    const search = await retrieve("выдача пропусков", DEMO_USER_ID, "hybrid", id);
    expect(search.mode).toBe("fts-fallback");
    expect(search.sources[0].chunkId).toBe(before[0].id);
    const model = embeddingModelId();
    await expect(repairIndex(id, model)).rejects.toThrow("unavailable");
    down = false;
    await db.query("update chunks set embedding=$1::vector,embedding_model=$2 where id=$3", [
      JSON.stringify(Array(1024).fill(0.02)),
      model,
      before[0].id,
    ]);
    const first = (await list())[0];
    await expect(repairIndex(id, "wrong")).rejects.toThrow();
    expect(await repairIndex(id, model)).toBe(before.length - 1);
    expect(await repairIndex(id, model)).toBe(0);
    expect((await inspectIndex(id)).missing).toBe(0);
    const after = await list();
    expect(after[0]).toEqual(first);
    expect(after.map((r) => r.id)).toEqual(before.map((r) => r.id));
    expect((await retrieve("выдача пропусков", DEMO_USER_ID, "hybrid", id)).mode).toBe("hybrid");
  } finally {
    globalThis.fetch = original;
    delete process.env.OPENROUTER_API_KEY;
    process.env.EMBEDDING_PROVIDER = "local";
    resetEnvCache();
  }
}, 30000);
