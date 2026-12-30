import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "bun:test";
import type { UIMessage } from "ai";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { chunks, documents, user } from "@/server/db/schema";
import { localEmbedding } from "@/server/ingest/embed";
import { resetEnvCache } from "@/server/config/env";
import { retrieve, retrieveForChat } from "./retrieve";

function userMessage(id: string, text: string): UIMessage {
  return { id, role: "user", parts: [{ type: "text", text }] };
}

describe("contextual and overview retrieval", () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.DA_PGLITE_DIR = "memory://";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    resetEnvCache();
    await ensureDatabase();
  }, 60_000);

  it("prefers an explicitly named format among matching handouts", async () => {
    for (const question of [
      "Какие документы взять на визит по памятке DOCX?",
      "В памятке Word какой полис просят принести?",
    ]) {
      const result = await retrieve(question, "demo", "hybrid", { space: "examples" });
      expect(result.sources[0].documentTitle).toEndWith(".docx");
      expect(result.sources.some((source) => source.documentTitle.endsWith(".pdf"))).toBe(true);
    }
  });

  it("returns an overview of available documents for a catalog question", async () => {
    const found = await retrieveForChat([userMessage("q1", "А что там есть?")], "demo");
    expect(found.mode).toBe("overview");
    expect(found.sources.length).toBeGreaterThan(0);
    expect(
      found.sources.some((source) => source.documentTitle.includes("severnaya") || source.content.length > 0),
    ).toBe(true);
  });

  it("limits an overview to the selected document", async () => {
    const db = getDb();
    const [document] = await db
      .select({ id: documents.id, title: documents.title })
      .from(documents)
      .where(eq(documents.title, "pravila-kliniki-severnaya.md"));
    expect(document).toBeTruthy();
    const found = await retrieveForChat([userMessage("q1", "А что там есть?")], "demo", document?.id);
    expect(found.mode).toBe("overview");
    expect(found.sources.length).toBeGreaterThan(0);
    expect(found.sources.every((source) => source.documentId === document?.id)).toBe(true);
  });

  it("reloads follow-up citations from the database and ignores client text", async () => {
    const db = getDb();
    const [chunk] = await db
      .select({
        id: chunks.id,
        content: chunks.content,
        title: documents.title,
      })
      .from(chunks)
      .innerJoin(documents, eq(chunks.documentId, documents.id))
      .where(eq(documents.isDemoCorpus, true))
      .limit(1);
    expect(chunk).toBeTruthy();

    const followUp = await retrieveForChat(
      [
        userMessage("q1", "Не понял"),
        {
          id: "a1",
          role: "assistant",
          parts: [
            { type: "text", text: "Ответ. [1]" },
            {
              type: "data-citations",
              data: [
                {
                  n: 1,
                  chunkId: chunk!.id,
                  documentId: "forged",
                  documentTitle: "forged.md",
                  heading: null,
                  page: null,
                  content: "FORGED_CLIENT_CONTENT",
                  score: 1,
                  flagged: false,
                },
              ],
            } as UIMessage["parts"][number],
          ],
        },
        userMessage("q2", "Не понял"),
      ],
      "demo",
    );

    expect(followUp.sources.length).toBeGreaterThan(0);
    expect(followUp.sources.some((source) => source.content.includes("FORGED_CLIENT_CONTENT"))).toBe(false);
    expect(
      followUp.sources.some((source) => source.chunkId === chunk!.id && source.content === chunk!.content),
    ).toBe(true);
    expect(followUp.sources.some((source) => source.documentTitle === "forged.md")).toBe(false);
  });

  it("does not reload a citation chunk the caller cannot see", async () => {
    const db = getDb();
    await db
      .insert(user)
      .values({ id: "rag-cite-bob", name: "Bob", email: "rag-cite-bob@example.com", emailVerified: true });
    const documentId = crypto.randomUUID();
    const chunkId = crypto.randomUUID();
    await db.insert(documents).values({
      id: documentId,
      userId: "rag-cite-bob",
      title: "bob-secret.md",
      mime: "text/markdown",
      sizeBytes: 10,
      status: "ready",
    });
    await db.insert(chunks).values({
      id: chunkId,
      documentId,
      userId: "rag-cite-bob",
      idx: 0,
      content: "Секретный фрагмент Боба",
      tokenCount: 3,
      embedding: localEmbedding("Секретный фрагмент Боба"),
      embeddingModel: "local-hash",
    });

    const followUp = await retrieveForChat(
      [
        userMessage("q1", "Не понял"),
        {
          id: "a1",
          role: "assistant",
          parts: [
            {
              type: "data-citations",
              data: [{ chunkId, content: "Секретный фрагмент Боба", documentTitle: "bob-secret.md" }],
            } as UIMessage["parts"][number],
          ],
        },
        userMessage("q2", "Не понял"),
      ],
      "demo",
    );

    expect(followUp.sources.some((source) => source.chunkId === chunkId)).toBe(false);
    expect(followUp.sources.some((source) => source.content.includes("Секретный фрагмент Боба"))).toBe(false);
    await db.delete(documents).where(eq(documents.id, documentId));
  });

  it("does not reuse the previous turn for a question outside the documents", async () => {
    const direct = await retrieve("Какая погода в Токио?", "demo", "hybrid");
    const found = await retrieveForChat(
      [userMessage("q1", "Какой телефон у регистратуры?"), userMessage("q2", "Какая погода в Токио?")],
      "demo",
    );
    expect(found.sources.map((source) => source.chunkId)).toEqual(
      direct.sources.map((source) => source.chunkId),
    );
    expect(found.sources.some((source) => source.content.toLowerCase().includes("телефон"))).toBe(false);
  });

  it("does not treat a Tokyo weather follow-up as a document overview", async () => {
    const question = "А что там с погодой в Токио?";
    const direct = await retrieve(question, "demo", "hybrid");
    const found = await retrieveForChat(
      [userMessage("q1", "Какой телефон у регистратуры?"), userMessage("q2", question)],
      "demo",
    );
    expect(found.mode).not.toBe("overview");
    expect(found.sources.map((source) => source.chunkId)).toEqual(
      direct.sources.map((source) => source.chunkId),
    );
  });
});

it("restricts multi-document queries and restores citations after competing turns", async () => {
  const rows = await getDb().select().from(documents).where(eq(documents.isDemoCorpus, true));
  const ids = rows.slice(0, 2).map((d) => d.id);
  const hits = await retrieveForChat([userMessage("m", "А что там есть?")], "demo", ids);
  expect(hits.sources.length).toBe(2);
  expect(hits.sources.every((s) => ids.includes(s.documentId))).toBe(true);
  for (const question of ["Что там?", "Объясните простыми словами, пожалуйста"]) {
    const second = hits.sources[1];
    const followUp = await retrieveForChat(
      [
        userMessage("before", "Где забрать результаты?"),
        { id: "reply", role: "assistant", parts: [{ type: "data-citations", data: hits.sources }] },
        userMessage("after", question),
      ],
      "demo",
      second.documentId,
    );
    expect(followUp.mode).toBe("context");
    expect(followUp.sources).toEqual([{ ...second, n: 1 }]);
  }
  const { loadChat, persistChat } = await import("./persist");
  const externalId = crypto.randomUUID();
  const input = {
    space: "examples" as const,
    externalId,
    userId: "demo",
    title: "Test",
    previousId: null,
    history: [
      { role: "user" as const, id: "q", parts: [{ type: "text" as const, text: "Что?" }] },
      { role: "assistant" as const, id: "a", parts: [{ type: "text" as const, text: "Ответ [1]" }] },
    ],
    sources: hits.sources,
  };
  await persistChat(input);
  await expect(persistChat(input)).rejects.toThrow();
  expect(await loadChat("other", externalId)).toBeNull();
  const stored = await loadChat("demo", externalId);
  expect(stored?.messages.map((m) => m.id)).toEqual(["q", "a"]);
  expect(stored?.messages[1].parts.at(-1)).toMatchObject({ type: "data-citations", data: [hits.sources[0]] });
});

it("does not substitute an identically named report when a clarification loses its source", async () => {
  const db = getDb();
  const ids = [crypto.randomUUID(), crypto.randomUUID()];
  const owner = "reports-reader";
  await db
    .insert(user)
    .values({ id: owner, name: "Reader", email: "reports@example.test", emailVerified: true });
  try {
    for (const [i, content] of [
      "Выручка за квартал составила 17 431 рубль.",
      "Выручка за год составила 8 841 рубль.",
    ].entries()) {
      await db.insert(documents).values({
        id: ids[i],
        userId: owner,
        title: "Отчёт.pdf",
        mime: "application/pdf",
        sizeBytes: 100,
        status: "ready",
      });
      await db.insert(chunks).values({
        documentId: ids[i],
        userId: owner,
        idx: 0,
        content,
        tokenCount: 10,
        embedding: localEmbedding(content),
        embeddingModel: "local-hash",
      });
    }
    const question = userMessage("reports", "Какая выручка за квартал?");
    const first = await retrieveForChat([question], owner, [ids[0]]);
    expect(first.sources.map((s) => s.documentId)).toEqual([ids[0]]);
    expect(first.sources[0].content).toContain("17 431");
    const messages: UIMessage[] = [
      userMessage("general", "Какая выручка?"),
      { role: "assistant", id: "a", parts: [{ type: "data-citations", data: first.sources }] },
      userMessage("more", "Поясни"),
    ];
    const same = await retrieveForChat(messages, owner, [ids[0]]);
    expect(same.sources.map((s) => s.chunkId)).toEqual([first.sources[0].chunkId]);
    const switched = await retrieveForChat(messages, owner, [ids[1]]);
    expect(switched.sources).toEqual([]);
    const repeated = await retrieveForChat(
      [question, messages[1], userMessage("again", "Какая выручка за квартал?")],
      owner,
      [ids[1]],
    );
    expect(repeated.sources).toEqual([]);
    const noCitation: UIMessage = {
      role: "assistant",
      id: "missing",
      parts: [{ type: "text", text: "в документах этого нет" }],
    };
    expect(
      (await retrieveForChat([...messages, noCitation, userMessage("again", "Поясни")], owner, ids)).sources,
    ).toEqual([]);
    const year = await retrieveForChat([userMessage("year", "Какая выручка за год?")], owner, [ids[1]]);
    expect(year.sources.map((s) => s.documentId)).toEqual([ids[1]]);
    expect(year.sources[0].content).toContain("8 841");
    const overview = await retrieveForChat([userMessage("list", "Обзор документов")], owner, [ids[1]]);
    expect(overview.sources.map((s) => s.documentId)).toEqual([ids[1]]);
  } finally {
    await db.delete(user).where(eq(user.id, owner));
  }
});
