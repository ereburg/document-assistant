export type RankedChunk = {
  content: string;
  documentTitle: string;
};

export type ExpectedHit = {
  phrase: string;
  document: string;
};

export function firstHitRank(rows: RankedChunk[], expected: ExpectedHit): number | null {
  const index = rows.findIndex(
    (row) => row.content.includes(expected.phrase) && row.documentTitle === expected.document,
  );
  return index === -1 ? null : index + 1;
}

export function hitAt(ranks: Array<number | null>, k: number): number {
  if (ranks.length === 0) return 0;
  return ranks.filter((rank) => rank !== null && rank <= k).length / ranks.length;
}

export function meanReciprocalRank(ranks: Array<number | null>): number {
  if (ranks.length === 0) return 0;
  const total = ranks.reduce<number>((sum, rank) => sum + (rank === null ? 0 : 1 / rank), 0);
  return total / ranks.length;
}

export function percentile(samples: number[], p: number) {
  if (!samples.length || p <= 0 || p > 1) throw new RangeError("Invalid percentile");
  return [...samples].sort((a, b) => a - b)[Math.ceil(samples.length * p) - 1];
}

export function citationAccuracy(text: string, rows: RankedChunk[], expected: ExpectedHit) {
  const links = [...new Set([...text.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])))];
  const correct = links.filter((n) => rows[n - 1] && firstHitRank([rows[n - 1]], expected) === 1);
  return { correct: correct.length, cited: links.length };
}
