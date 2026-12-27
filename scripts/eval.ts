import { readFile, writeFile } from "node:fs/promises";
import { getEnv } from "../src/server/config/env";
import { ensureDatabase } from "../src/server/db/bootstrap";
import { firstHitRank, hitAt, meanReciprocalRank } from "../src/server/rag/metrics";
import { retrieve, type RetrieveMode } from "../src/server/rag/retrieve";

type Question = {
  question: string;
  answered: boolean;
  document?: string;
  phrase?: string;
};

const questionsPath = "eval/questions.jsonl";
const resultsPath = "eval/results.md";

function moscowDate() {
  return new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", dateStyle: "long" }).format(
    new Date(),
  );
}

async function writeSkipped(reason: string) {
  const markdown = `# Результаты оценки

Дата: ${moscowDate()} (Europe/Moscow).

Метрики не посчитаны.

${reason}

Числа hit@k и MRR в этот файл не записаны: без семантической модели эмбеддингов и прогона по проиндексированному корпусу они были бы выдумкой.
`;
  await writeFile(resultsPath, markdown);
  console.log(markdown);
}

function percent(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

async function loadQuestions(): Promise<Question[]> {
  const raw = await readFile(questionsPath, "utf8");
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Question);
}

async function scoreMode(questions: Question[], mode: RetrieveMode) {
  const ranks: Array<number | null> = [];
  let unansweredHeld = 0;
  let unansweredTotal = 0;
  for (const item of questions) {
    const found = await retrieve(item.question, "demo", mode);
    if (!item.answered) {
      unansweredTotal += 1;
      if (found.sources.length === 0) unansweredHeld += 1;
      continue;
    }
    if (!item.document || !item.phrase)
      throw new Error(`У вопроса нет ожидаемого источника: ${item.question}`);
    ranks.push(firstHitRank(found.sources, { document: item.document, phrase: item.phrase }));
  }
  return {
    hit1: hitAt(ranks, 1),
    hit3: hitAt(ranks, 3),
    hit5: hitAt(ranks, 5),
    mrr: meanReciprocalRank(ranks),
    unansweredHeld,
    unansweredTotal,
    answered: ranks.length,
  };
}

if (!process.env.EMBEDDING_PROVIDER) process.env.EMBEDDING_PROVIDER = "local";
if (
  process.env.EMBEDDING_PROVIDER !== "local" &&
  !(process.env.EMBEDDING_BASE_URL && process.env.EMBEDDING_API_KEY)
) {
  process.env.EMBEDDING_PROVIDER = "local";
}

await ensureDatabase();
const questions = await loadQuestions();
const env = getEnv();
const provider =
  env.EMBEDDING_PROVIDER === "local" || !env.EMBEDDING_BASE_URL ? "local" : env.EMBEDDING_PROVIDER;
const local = provider === "local";

try {
  const vector = await scoreMode(questions, "vector");
  const hybrid = await scoreMode(questions, "hybrid");
  const rows = [
    ["вектор", vector],
    ["гибрид, RRF k=60", hybrid],
  ] as const;
  const table = [
    "| режим | hit@1 | hit@3 | hit@5 | MRR | вопросы без ответа, порог удержал |",
    "| --- | --- | --- | --- | --- | --- |",
    ...rows.map(
      ([label, score]) =>
        `| ${label} | ${percent(score.hit1)} | ${percent(score.hit3)} | ${percent(score.hit5)} | ${score.mrr.toFixed(3)} | ${score.unansweredHeld}/${score.unansweredTotal} |`,
    ),
  ].join("\n");
  const markdown = `# Результаты оценки

Дата: ${moscowDate()} (Europe/Moscow).

${local ? "Эмбеддинги локальные: это хеш токенов (`local-hash`), не семантическая модель. Таблица ниже — настоящий прогон по демо-корпусу в этом режиме. По ней нельзя судить о качестве нейросетевого поиска." : `Модель эмбеддингов: ${env.EMBEDDING_MODEL}. Провайдер: ${provider}.`}

Размер фрагмента: ${env.CHUNK_SIZE} символов, перекрытие: ${env.CHUNK_OVERLAP}. Порог сходства: ${env.RETRIEVAL_MIN_SIMILARITY}. Top-k: ${env.RETRIEVAL_TOP_K}. Провайдер эмбеддингов в прогоне: ${provider}.

Вопросов с ответом в корпусе: ${vector.answered}. Вопросов без ответа в документах: ${vector.unansweredTotal}. Для вопросов без ответа «порог удержал» значит, что retrieve не вернул ни одного фрагмента. У гибридного режима в этот список может попасть полнотекстовое совпадение даже при низком векторном сходстве: это не подмена порога.

${table}

Набор: \`eval/questions.jsonl\`. Попадание — фрагмент в top-k содержит ключевую фразу и имя ожидаемого файла.
`;
  await writeFile(resultsPath, markdown);
  console.log(markdown);
  process.exit(0);
} catch (error) {
  const message = error instanceof Error ? error.message : "неизвестная ошибка";
  await writeSkipped(`Прогон остановился до таблицы: ${message}`);
  process.exit(0);
}
