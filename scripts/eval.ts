import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { ensureDatabase } from "../src/server/db/bootstrap";
import { getPool } from "../src/server/db/client";
import { DEMO_USER_ID } from "../src/server/db/constants";
import { resetEnvCache } from "../src/server/config/env";
import { enqueueDocument } from "../src/server/ingest/queue";
import { processDocument } from "../src/server/ingest/process";
import { getEmbeddingProvider } from "../src/server/ingest/embed";
import { retrieve } from "../src/server/rag/retrieve";
import { firstHitRank, hitAt, meanReciprocalRank, gradeAnswer } from "../src/server/rag/metrics";
import { buildSystemPrompt } from "../src/server/rag/prompt";
import { NO_ANSWER, type CitationSource } from "../src/server/rag/types";

const semantic = process.argv.includes("--semantic");
const answers = process.argv.includes("--answers");
const check = process.argv.includes("--check");
const scan = process.argv.includes("--scan") || check;
if (check && (semantic || answers)) throw Error("CI uses offline local-hash only");
const model = "unsloth/Qwen4-35B-A3B-GGUF:UD-Q4_K_M";
const item = z.discriminatedUnion("answered", [
  z.object({
    question: z.string().min(1),
    answered: z.literal(true),
    document: z.string().min(1),
    phrase: z.string().min(1),
    fact: z.string().min(1).optional(),
    page: z.number().int().positive().optional(),
  }),
  z.object({ question: z.string().min(1), answered: z.literal(false) }),
]);

const sets = { questions: 27, paraphrases: 44, holdout: 32, scan: 6, club: 12 };
async function load(name: keyof typeof sets) {
  const cases = (await readFile("eval/" + name + ".jsonl", "utf8"))
    .trim()
    .split("\n")
    .map((line) => item.parse(JSON.parse(line)));
  if (cases.length !== sets[name] || new Set(cases.map((q) => q.question)).size !== cases.length)
    throw Error("Invalid evaluation set: " + name);
  return cases;
}
async function ingest(title: string, bytes: Uint8Array) {
  const id = crypto.randomUUID();
  await enqueueDocument(
    { id, title, userId: DEMO_USER_ID, mime: title.endsWith(".pdf") ? "application/pdf" : "text/markdown" },
    bytes,
  );
  await processDocument(id, "eval");
  return id;
}
async function generate(question: string, sources: CitationSource[]) {
  if (!sources.length) return NO_ANSWER;
  const response = await fetch("http://127.0.0.1:8000/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(90000),
    body: JSON.stringify({
      model,
      temperature: 0,
      max_tokens: 160,
      chat_template_kwargs: { enable_thinking: false },
      messages: [
        { role: "system", content: buildSystemPrompt(sources) },
        { role: "user", content: question },
      ],
    }),
  });
  if (!response.ok) throw Error("Local chat HTTP " + response.status);
  const data = z
    .object({
      model: z.literal(model),
      choices: z.array(z.object({ message: z.object({ content: z.string().min(1) }) })).min(1),
    })
    .parse(await response.json());
  return data.choices[0].message.content;
}
async function score(name: keyof typeof sets, scope?: string[]) {
  const questions = await load(name);
  const expected = { questions: 22, paraphrases: 44, holdout: 24, scan: 4, club: 6 };
  if (questions.filter((q) => q.answered).length !== expected[name])
    throw Error("Invalid answer count: " + name);
  const db = getPool();
  const corpus = (
    await db.query(
      "select d.title,c.content,c.page,c.embedding_model from documents d join chunks c on c.document_id=d.id where d.status='ready' and ($1::uuid[] is null or d.id=any($1))",
      [scope ?? null],
    )
  ).rows;
  const provider = getEmbeddingProvider();
  if (!corpus.length || corpus.some((c) => c.embedding_model !== provider.model))
    throw Error("Missing embeddings for " + name);
  for (const q of questions)
    if (
      q.answered &&
      !corpus.some(
        (c) => c.title === q.document && c.content.includes(q.phrase) && (!q.page || q.page === c.page),
      )
    )
      throw Error("Invalid ground truth: " + q.question);
  for (const mode of ["vector", "hybrid"] as const) {
    const ranks: (number | null)[] = [];
    let held = 0,
      negative = 0,
      ms = 0,
      tokens = 0;
    const outcomes = [];
    for (const q of questions) {
      const start = performance.now();
      const found = await retrieve(q.question, DEMO_USER_ID, mode, scope);
      ms += performance.now() - start;
      tokens += found.embeddingTokens;
      if (found.model !== provider.model) throw Error("Unexpected embedding fallback: " + q.question);
      if (q.answered) ranks.push(firstHitRank(found.sources, q));
      else {
        negative++;
        if (!found.sources.length) held++;
        else if (mode === "hybrid")
          console.log(
            "negative-hit",
            name,
            q.question,
            found.sources[0].documentTitle,
            found.sources[0].heading,
          );
      }
      if (answers && mode === "hybrid" && (name === "holdout" || name === "scan")) {
        const text = await generate(q.question, found.sources);
        const result = gradeAnswer(q, text, found.sources);
        outcomes.push(result);
        console.log(
          "answer",
          JSON.stringify({ question: q.question, text, ...result, generated: found.sources.length > 0 }),
        );
      }
    }
    const stats = {
      name,
      mode,
      provider: provider.model,
      total: ranks.length,
      hit1: hitAt(ranks, 1),
      hit3: hitAt(ranks, 3),
      mrr: meanReciprocalRank(ranks),
      held,
      negative,
      ms: ms / questions.length,
      tokens,
    };
    console.log("score", JSON.stringify(stats));
    if (outcomes.length)
      console.log(
        "answers",
        name,
        JSON.stringify({
          facts: outcomes.filter((x) => x.fact).length,
          citations: outcomes.filter((x) => x.citation).length,
          grounded: outcomes.filter((x) => x.fact && x.citation).length,
          refused: outcomes.filter((x) => x.refusal).length,
        }),
      );
    if (check && mode === "hybrid") {
      const floors = {
        questions: [19, 22, 0.93, 5],
        paraphrases: [39, 44, 0.93, 0],
        holdout: [21, 24, 0.93, 8],
        scan: [4, 4, 1, 2],
        club: [6, 6, 1, 6],
      };
      const [top1, top3, mrr, minHeld] = floors[name];
      if (
        stats.hit1 < top1 / ranks.length ||
        stats.hit3 < top3 / ranks.length ||
        stats.mrr < mrr ||
        held < minHeld
      )
        throw Error("Retrieval regression: " + name);
    }
  }
}
async function run() {
  const dir = await mkdtemp(join(tmpdir(), "context-eval-"));
  try {
    Object.assign(process.env, {
      DATABASE_URL: "",
      DA_PGLITE_DIR: "memory://",
      UPLOADS_DIR: dir,
      EMBEDDING_PROVIDER: semantic ? "openai-compatible" : "local",
      EMBEDDING_BASE_URL: "http://127.0.0.1:39847/v1",
      EMBEDDING_MODEL: "qwen3-embedding",
      EMBEDDING_QUERY_MODEL: "qwen3-embedding",
      EMBEDDING_API_KEY: "fixture",
      RETRIEVAL_MIN_SIMILARITY: "0.25",
      RETRIEVAL_TOP_K: "6",
      CHUNK_SIZE: "800",
      CHUNK_OVERLAP: "150",
      DAILY_LIMIT_RUB: "50",
      BETTER_AUTH_SECRET: crypto.randomUUID(),
    });
    delete process.env.OPENROUTER_API_KEY;
    resetEnvCache();
    await ensureDatabase();
    await score("questions");
    await score("paraphrases");
    const ids = [];
    for (const name of ["archive.md", "library.md", "workshop.md"])
      ids.push(await ingest(name, await readFile("eval/holdout/" + name)));
    await score("holdout", ids);
    await score("club", [await ingest("club.md", await readFile("eval/club.md"))]);
    if (scan) {
      const { chromium } = await import("playwright");
      const { makeScan } = await import("../e2e/scan");
      const browser = await chromium.launch();
      try {
        const id = await ingest("scan.pdf", await makeScan(await browser.newPage()));
        await score("scan", [id]);
      } finally {
        await browser.close();
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
await run().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
