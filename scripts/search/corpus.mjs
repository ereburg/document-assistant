import { readFileSync, readdirSync } from "node:fs";
import { demoDocuments } from "@context/demo-data";
const read = (path) => readFileSync("eval/" + path, "utf8");
const clinic = demoDocuments.filter((doc) => doc.kind !== "scan");
const holdout = readdirSync("eval/holdout")
  .sort()
  .map((name) => ({ name, text: read("holdout/" + name) }));
// Text rendered by e2e/scan.ts. OCR itself is measured in the offline test.
const scan = [
  {
    name: "scan.pdf",
    pages: [
      "Памятка пациента",
      "СЕВЕРНАЯ / ПАМЯТКА\nПравила записи\nРегистратура работает ежедневно. Запись открыта до 20:00. Первичный приём длится 30 минут. Для визита понадобится паспорт. Patient information",
    ],
  },
];
function corpus(list) {
  return list.map(({ name, text, pages = [text] }) => ({
    id: name,
    pages: pages.map((text) => ({ text })),
    rows: pages.flatMap((page, n) =>
      page
        .split(/\n+|(?<=[.!?])\s+/u)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((quote) => ({ id: name, page: n + 1, quote })),
    ),
  }));
}
export const suites = Object.entries({ questions: clinic, paraphrases: clinic, holdout, scan }).map(
  ([name, list]) => ({
    name,
    docs: corpus(list),
    cases: read(name + ".jsonl")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line)),
  }),
);
export const perf = corpus(
  Array.from({ length: 20 }, (_, i) => clinic.map((d) => ({ ...d, name: i + "-" + d.name }))).flat(),
);
const norm = (s) => s.toLowerCase().replaceAll("ё", "е").replace(/\s+/g, " ");
export function matches(c, r) {
  return r?.id === c.document && (!c.page || r.page === c.page) && norm(r.quote).includes(norm(c.phrase));
}

function evaluation(name) {
  const { documents, cases } = JSON.parse(read(name + ".json"));
  return {
    name,
    docs: corpus(documents),
    cases: cases.map(([question, document, page, phrase]) => ({
      question,
      document,
      page,
      phrase,
      answered: !!document,
    })),
  };
}
export const transfer = evaluation("transfer");
export const unseen = evaluation("unseen");
