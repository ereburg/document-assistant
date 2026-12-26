import { createHash } from "node:crypto";
import { readFile, readdir, rename, writeFile } from "node:fs/promises";
import { z } from "zod";
import { streamText } from "ai";
import { getEnv } from "../src/lib/env";
import { getPool } from "../src/lib/db/client";
import { getEmbeddingProvider } from "../src/lib/ingest/embed";
import { detectDocumentKind } from "../src/lib/ingest/detect";
import { parseDocument } from "../src/lib/ingest/parse";
import { chunkPages } from "../src/lib/ingest/chunk";
import {
  citationAccuracy,
  firstHitRank,
  hitAt,
  meanReciprocalRank,
  percentile,
} from "../src/lib/rag/metrics";
import { compareSearch } from "../src/lib/rag/retrieve";
import { RRF_K } from "../src/lib/rag/rrf";
import { parseCitations } from "../src/lib/rag/citations";
import { buildSystemPrompt } from "../src/lib/rag/prompt";
import { resolveChatModel } from "../src/lib/llm/providers";
import { costRub } from "../src/lib/llm/pricing";

const schema = z.discriminatedUnion("answered", [
  z.object({ question: z.string().min(1), answered: z.literal(false) }),
  z.object({
    question: z.string().min(1),
    answered: z.literal(true),
    document: z.string().min(1),
    phrase: z.string().min(1),
  }),
]);
const modes = ["fts", "vector", "hybrid"] as const;

async function corpus() {
  const env = getEnv();
  const names = (await readdir("eval/docs")).filter((n) => /\.(pdf|md|markdown|docx)$/i.test(n)).sort();
  const hash = createHash("sha256");
  const { rows } = await getPool().query(`select title, idx, content, embedding::text as vector from documents
    join chunks on documents.id = document_id where session_id = 'demo' and status='ready' order by idx`);
  if (!names.length || rows.some((r) => !names.includes(r.title)))
    throw new Error("Состав базы отличается от eval/docs");
  for (const name of names) {
    const bytes = await readFile("eval/docs/" + name);
    hash.update(name).update(bytes);
    const kind = detectDocumentKind(bytes, name)!.kind;
    const drafts = chunkPages(await parseDocument(new Uint8Array(bytes), kind), {
      size: env.CHUNK_SIZE,
      overlap: env.CHUNK_OVERLAP,
    });
    const saved = rows.filter((r) => r.title === name);
    if (
      !drafts.length ||
      saved.length !== drafts.length ||
      drafts.some((d, i) => saved[i].content !== d.content || saved[i].idx !== i)
    )
      throw new Error("Нужна новая индексация " + name);
    // Compare every stored vector with the requested model on this small reference set.
    for (let i = 0; i < saved.length; i += env.EMBED_BATCH_SIZE) {
      const batch = saved.slice(i, i + env.EMBED_BATCH_SIZE);
      const current = await getEmbeddingProvider().embedDocuments(batch.map((r) => r.content));
      if (
        batch.some(
          (r, j) => !current.embeddings[j] || !sameVector(JSON.parse(r.vector), current.embeddings[j]),
        )
      )
        throw new Error("Изменилась модель, переиндексируйте корпус");
    }
  }
  return { version: hash.digest("hex").slice(0, 16), rows };
}

function sameVector(a: number[], b: number[]) {
  return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.0001);
}

async function run() {
  const env = getEnv();
  if (env.RETRIEVAL_TOP_K < 5) throw new Error("Для hit@5 нужен top-k ≥ 5");
  const raw = await readFile("eval/questions.jsonl", "utf8");
  const questions = raw
    .trim()
    .split("\n")
    .map((line) => schema.parse(JSON.parse(line)));
  const { version, rows } = await corpus();
  const live = process.argv.includes("--answers") ? resolveChatModel() : null;
  const lab = process.argv.indexOf("--question");
  const subset = lab < 0 ? questions : [schema.parse({ question: process.argv[lab + 1], answered: false })];
  const results = [];
  let cited = 0,
    correct = 0,
    responses = 0,
    supported = 0,
    refused = 0;
  const ttft: number[] = [];
  const misses = [];
  for (const item of subset) {
    if (item.answered && !rows.some((r) => r.title === item.document && r.content.includes(item.phrase)))
      throw new Error("Эталон отсутствует в корпусе: " + item.phrase);
    const found = await compareSearch(item.question, "demo");
    results.push({ item, found });
    if (lab >= 0) {
      const all = [
        ...new Map(modes.flatMap((mode) => found[mode].map((s) => [s.chunkId, s] as const))).values(),
      ];
      console.table(
        all.map((s) => ({
          file: s.documentTitle,
          fragment: s.heading ?? s.content.slice(0, 36),
          ...Object.fromEntries(
            modes.map((m) => [m, found[m].find((hit) => hit.chunkId === s.chunkId)?.n ?? "—"]),
          ),
        })),
      );
      console.log(
        "мс",
        found.ms,
        "Оценка эмбеддинга, ₽",
        costRub({
          provider: found.provider,
          kind: "embed",
          inputTokens: found.embeddingTokens,
          outputTokens: 0,
        }),
      );
    }
    if (!item.answered && !found.hybrid.length) refused++;
    if (live && found.hybrid.length) {
      const start = performance.now();
      const output = streamText({
        model: live.model,
        system: buildSystemPrompt(found.hybrid, false),
        prompt: item.question,
        temperature: 0,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(60000),
        maxOutputTokens: 512,
      });
      let answer = "";
      for await (const delta of output.textStream) {
        if (!answer && delta) {
          ttft.push(Math.round(performance.now() - start));
          if (lab >= 0) console.log("До первого токена после поиска, мс", ttft.at(-1));
        }
        answer += delta;
      }
      if (!answer) throw new Error("Нет текста ответа");
      if (lab >= 0) console.log(answer);
      if (!item.answered && parseCitations(answer, found.hybrid).refused) refused++;
      if (item.answered) {
        const score = citationAccuracy(answer, found.hybrid, item);
        supported += Number(score.correct > 0);
        cited += score.cited;
        correct += score.correct;
        responses++;
      }
    }
    if (item.answered && firstHitRank(found.hybrid, item) !== 1) misses.push(item.question);
  }
  if (lab >= 0) return;
  const lines = [
    "# Проверка поиска",
    "",
    `Корпус ${version}, ${rows.length} фрагментов. Вопросы ${createHash("sha256").update(raw).digest("hex").slice(0, 16)}, всего ${results.length}.`,
    `Модель ${env.EMBEDDING_MODEL}, запросы ${env.EMBEDDING_QUERY_MODEL || env.EMBEDDING_MODEL}, ${env.EMBEDDING_DIMENSIONS} измерений. Нарезка ${env.CHUNK_SIZE}, перекрытие ${env.CHUNK_OVERLAP}, top-k ${env.RETRIEVAL_TOP_K}, порог > ${env.RETRIEVAL_MIN_SIMILARITY}, RRF k=${RRF_K}.`,
    "",
    "| Поиск | hit@1 | hit@3 | hit@5 | MRR | Пустая выдача на вопросах без ответа | p50, мс | p95, мс |",
    "|---|---:|---:|---:|---:|---:|---:|---:|",
  ];
  for (const mode of modes) {
    const ranks = results.flatMap(({ item, found }) =>
      item.answered ? [firstHitRank(found[mode], item)] : [],
    );
    const negative = results.filter((r) => !r.item.answered);
    if (!negative.length || !ranks.length) throw new Error("Нужны оба класса вопросов");
    const ms = results.map((r) => r.found.ms[mode]);
    lines.push(
      "| " +
        [
          mode,
          ...[1, 3, 5].map((k) => (hitAt(ranks, k) * 100).toFixed(1) + "%"),
          meanReciprocalRank(ranks).toFixed(3),
          negative.filter((r) => !r.found[mode].length).length + "/" + negative.length,
          percentile(ms, 0.5).toFixed(2),
          percentile(ms, 0.95).toFixed(2),
        ].join(" | ") +
        " |",
    );
  }
  lines.push(
    "",
    "Попадание требует точного имени файла и фразы в одном фрагменте. Для vector и hybrid учтено получение вектора запроса. Для FTS измерен только текстовый поиск. Один проход без прогрева. Пустая выдача означает отказ до вызова LLM.",
    "",
    live
      ? `Hybrid, ${live.modelId}. Верных уникальных ссылок на эталонный фрагмент — ${correct} из ${cited} в ${responses} ответах на вопросы с эталоном. Хотя бы одна верная ссылка в ${supported} из ${results.filter((r) => r.item.answered).length} вопросов. Отказы с учётом генерации — ${refused} из ${results.filter((r) => !r.item.answered).length}. Время до первого токена после поиска, медиана — ${ttft.length ? percentile(ttft, 0.5) : "—"} мс.`
      : "Генерация отключена. Верность ссылок модели в этом прогоне не измерялась. Для её оценки предусмотрен отдельный прогон с --answers.",
    "",
    "## Где первый результат hybrid не совпал с эталоном",
    "",
    ...misses.map((q) => "- " + q),
    "",
  );
  const target = live ? "eval/answers.md" : "eval/results.md";
  const temp = target + "." + process.pid + ".tmp";
  await writeFile(temp, lines.join("\n"));
  await rename(temp, target);
  console.log(lines.join("\n"));
}

if (
  !process.env.DATABASE_URL ||
  process.env.EMBEDDING_PROVIDER === "local" ||
  !process.env.EMBEDDING_BASE_URL ||
  !process.env.EMBEDDING_API_KEY
) {
  console.log("Пропуск. Нужны PostgreSQL и семантическая модель. Отчёт сохранён без изменений.");
} else {
  try {
    await run();
  } finally {
    await getPool().end();
  }
}
