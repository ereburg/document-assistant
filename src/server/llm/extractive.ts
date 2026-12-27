import "server-only";

import { NO_ANSWER } from "@/entities/chat-message";
import type { LeadInput } from "@/entities/lead";
import type { CitationSource } from "@/entities/source";

const STOP = new Set([
  "и",
  "в",
  "во",
  "на",
  "по",
  "до",
  "из",
  "ли",
  "у",
  "к",
  "ко",
  "с",
  "со",
  "что",
  "как",
  "это",
  "для",
  "или",
  "не",
  "а",
  "о",
  "об",
  "от",
  "за",
  "же",
  "бы",
  "то",
  "все",
  "при",
  "есть",
  "мой",
  "моя",
  "мои",
  "мне",
  "меня",
  "можно",
  "какой",
  "какая",
  "какие",
  "какое",
  "сколько",
  "когда",
  "где",
  "кто",
  "чем",
  "клиника",
  "клиники",
  "клинику",
  "клинике",
  "северная",
  "северной",
  "северную",
  "документ",
  "документа",
  "документы",
  "вымышленный",
  "вымышленная",
  "настоящей",
  "настоящая",
  "пациента",
]);

export function tokenize(text: string) {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length > 2 && !STOP.has(token));
}

export function splitSentences(content: string) {
  return (
    content
      .split(/(?<=[.!?])\s+|\n+/)
      .map((sentence) => sentence.replace(/\s+/g, " ").trim())
      // A short line can still be a complete tariff or opening-hours fact.
      .filter(
        (sentence) =>
          sentence.length > 24 || /\d\s*₽/.test(sentence) || /\b(?:[01]?\d|2[0-3]):[0-5]\d\b/.test(sentence),
      )
  );
}

export function composeExtractiveAnswer(question: string, sources: CitationSource[]) {
  const questionTokens = new Set(tokenize(question));
  if (questionTokens.size === 0 || sources.length === 0) return NO_ANSWER;

  const scored = sources.flatMap((source) =>
    splitSentences(source.content).map((sentence) => {
      const tokens = [...new Set(tokenize(sentence))];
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
