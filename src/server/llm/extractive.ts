import "server-only";

import { NO_ANSWER } from "@/entities/chat-message";
import type { LeadInput } from "@/entities/lead";
import type { CitationSource } from "@/entities/source";

import { reportingPeriod, tokenize, splitSentences } from "@context/core/lexical";
export { tokenize, splitSentences };

export function composeExtractiveAnswer(question: string, sources: CitationSource[]) {
  const questionTokens = new Set(tokenize(question));
  if (questionTokens.size === 0 || sources.length === 0) return NO_ANSWER;

  const period = reportingPeriod(question);
  const topics = period ? [...questionTokens].filter((word) => !period.test(word)) : [];
  const scored = sources.flatMap((source) =>
    splitSentences(source.content)
      .filter((sentence) => !period || period.test(sentence))
      .map((sentence) => {
        const tokens = [...new Set(tokenize(sentence))];
        if (topics.length && !topics.some((word) => tokens.includes(word)))
          return { sentence, n: source.n, overlap: 0 };
        const overlap = tokens.filter((token) => questionTokens.has(token)).length;
        return { sentence, n: source.n, overlap };
      }),
  );
  scored.sort((left, right) => right.overlap - left.overlap);
  const best = scored[0]?.overlap ?? 0;
  const picked = scored.filter((item) => item.overlap > 0 && item.overlap === best);
  if (picked.length === 0) return NO_ANSWER;

  const seen = new Set<string>();
  const unique = picked.filter((item) => {
    const key = item.sentence.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return unique
    .slice(0, 3)
    .map((item) => `${item.sentence.replace(/[.!?…]+$/u, "")}. [${item.n}]`)
    .join(" ");
}

export function parseLeadRequest(text: string): LeadInput | null {
  if (!/(запис|запиш|заявк|при[её]м|перезвон|оставь)/i.test(text)) return null;
  const phone = text.match(/\+?\d[\d\s()-]{8,}\d/);
  const email = text.match(/[\w.+-]+@[\w.-]+\.[a-zа-я]{2,}/i);
  const contact = (phone?.[0] ?? email?.[0])?.replace(/\s+/g, " ").trim();
  if (!contact) return null;
  const nameMatch = text.match(/(?:меня зовут|имя[:\s]+|запиши(?:те)?|для)\s+([A-ZА-ЯЁ][\p{L}-]{1,40})/iu);
  return {
    name: nameMatch?.[1] ?? "Пациент",
    contact,
    summary: text.replace(/\s+/g, " ").trim().slice(0, 280),
  };
}
