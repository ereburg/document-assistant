import "server-only";

export const RRF_K = 60;

export function reciprocalRankFusion<T>(
  legs: { id: string; item: T }[][],
  k = RRF_K,
): { id: string; item: T; score: number }[] {
  const fused = new Map<string, { item: T; score: number }>();
  for (const leg of legs) {
    leg.forEach((entry, index) => {
      const addition = 1 / (k + index + 1);
      const current = fused.get(entry.id);
      if (current) current.score += addition;
      else fused.set(entry.id, { item: entry.item, score: addition });
    });
  }
  return (
    [...fused.entries()]
      .map(([id, value]) => ({ id, item: value.item, score: value.score }))
      // Stable sort preserves the primary ranking on ties, independent of random chunk IDs.
      .sort((left, right) => right.score - left.score)
  );
}
