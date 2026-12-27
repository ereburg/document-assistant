import { describe, expect, it } from "bun:test";
import { firstHitRank, hitAt, meanReciprocalRank } from "./metrics";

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
