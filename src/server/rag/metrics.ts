import "server-only";
import { parseCitations } from "./citations";
import type { CitationSource } from "./types";

export type RankedChunk = {
  content: string;
  page?: number | null;
  documentTitle: string;
};

export type ExpectedHit = {
  phrase: string;
  page?: number;
  document: string;
};

export function firstHitRank(rows: RankedChunk[], expected: ExpectedHit): number | null {
  const index = rows.findIndex(
    (row) =>
      row.content.includes(expected.phrase) &&
      row.documentTitle === expected.document &&
      (!expected.page || row.page === expected.page),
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

type AnswerCase =
  | { answered: false }
  | { answered: true; fact?: string; document: string; phrase: string; page?: number };
export function gradeAnswer(expected: AnswerCase, text: string, sources: CitationSource[]) {
  const parsed = parseCitations(text, sources);
  if (!expected.answered) return { refusal: parsed.refused, fact: false, citation: false };
  if (!expected.fact) throw Error("Expected fact is missing");
  const normalized = text.replace(/\[\d+\]/g, "").toLowerCase();
  const escaped = expected.fact.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const fact =
    !parsed.refused &&
    new RegExp("(?<![\\p{L}\\p{N}])" + escaped + "(?![\\p{L}\\p{N}])", "u").test(normalized);
  const citation = parsed.used.some(
    (s) =>
      s.documentTitle === expected.document &&
      s.content.includes(expected.phrase) &&
      (!expected.page || expected.page === s.page),
  );
  return { refusal: false, fact, citation };
}
