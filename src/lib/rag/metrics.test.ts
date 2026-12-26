import { describe, expect, it } from "bun:test";
import { citationAccuracy, percentile, firstHitRank, hitAt, meanReciprocalRank } from "./metrics";

describe("retrieval metrics", () => {
  const rows = [
    { content: "Запись с 07:30", documentTitle: "pravila-kliniki-severnaya.md" },
    { content: "Терапевт — 2 400 ₽", documentTitle: "tarify-kliniki-severnaya.md" },
  ];

  it("finds the first chunk that contains the phrase in the expected document", () => {
    expect(firstHitRank(rows, { phrase: "2 400", document: "tarify-kliniki-severnaya.md" })).toBe(2);
    expect(firstHitRank(rows, { phrase: "МРТ", document: "pravila-kliniki-severnaya.md" })).toBeNull();
  });

  it("counts unique links including invalid numbers and rejects similar filenames", () => {
    const expected = { phrase: "2 400", document: rows[1].documentTitle };
    expect(citationAccuracy("[2] [2] [7] [1]", rows, expected)).toEqual({ correct: 1, cited: 3 });
    expect(citationAccuracy("Текст", rows, expected)).toEqual({ correct: 0, cited: 0 });
    expect(firstHitRank(rows, { ...expected, document: "severnaya.md" })).toBeNull();
  });

  it("computes nearest-rank percentiles without reordering samples", () => {
    const samples = [90, 8, 2, 4];
    expect(percentile(samples, 0.95)).toBe(90);
    expect(percentile(samples, 0.5)).toBe(4);
    expect(samples[0]).toBe(90);
    expect(() => percentile([], 0.95)).toThrow();
  });

  it("computes hit@k and MRR", () => {
    expect(hitAt([1, 3, null], 1)).toBeCloseTo(1 / 3);
    expect(hitAt([1, 3, null], 3)).toBeCloseTo(2 / 3);
    expect(meanReciprocalRank([1, 2, null])).toBeCloseTo((1 + 0.5 + 0) / 3);
  });
});
