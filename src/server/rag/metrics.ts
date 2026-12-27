import "server-only";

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
    (row) => row.content.includes(expected.phrase) && row.documentTitle.includes(expected.document),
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
