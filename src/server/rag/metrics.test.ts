import { describe, expect, it } from "bun:test";
import { gradeAnswer, firstHitRank, hitAt, meanReciprocalRank } from "./metrics";

describe("retrieval metrics", () => {
  const rows = [
    { content: "Запись с 07:30", documentTitle: "pravila-kliniki-severnaya.md" },
    { content: "Терапевт — 2 400 ₽", documentTitle: "tarify-kliniki-severnaya.md" },
  ];

  it("finds the first chunk that contains the phrase in the expected document", () => {
    expect(firstHitRank(rows, { phrase: "2 400", document: "tarify-kliniki-severnaya.md" })).toBe(2);
    expect(firstHitRank(rows, { phrase: "МРТ", document: "pravila-kliniki-severnaya.md" })).toBeNull();
  });

  it("computes hit@k and MRR", () => {
    expect(hitAt([1, 3, null], 1)).toBeCloseTo(1 / 3);
    expect(hitAt([1, 3, null], 3)).toBeCloseTo(2 / 3);
    expect(meanReciprocalRank([1, 2, null])).toBeCloseTo((1 + 0.5 + 0) / 3);
  });
});

it("scores the expected fact, page and refusal independently", () => {
  const source = {
    n: 1,
    chunkId: "c",
    documentId: "d",
    documentTitle: "scan.pdf",
    heading: null,
    page: 2,
    content: "Бронь на 30 минут",
    score: 1,
    flagged: false,
  };
  const q = { answered: true as const, document: "scan.pdf", page: 2, fact: "30", phrase: "30 минут" };
  expect(gradeAnswer(q, "30 минут [1].", [source])).toMatchObject({ fact: true, citation: true });
  expect(gradeAnswer(q, "130 минут [1].", [source]).fact).toBe(false);
  expect(gradeAnswer(q, "30 минут [1].", [{ ...source, page: 3 }]).citation).toBe(false);
  expect(gradeAnswer(q, "30 минут [8].", [source]).citation).toBe(false);
  expect(gradeAnswer({ answered: false }, "В документах этого нет.", [source]).refusal).toBe(true);
  expect(gradeAnswer({ answered: false }, "В документах этого нет. Возможно, 5.", [source]).refusal).toBe(
    false,
  );
});
