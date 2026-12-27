import { NO_ANSWER, type CitationSource } from "./types";

export function parseCitations(text: string, candidates: CitationSource[]) {
  const cleaned = text
    .replace(/\[\d+\]/g, "")
    .trim()
    .replace(/[.!…]+$/, "")
    .trim()
    .toLowerCase();
  const refused = cleaned === NO_ANSWER;
  // Some local models return a title and page instead of the numeric marker.
  // Recover only an unambiguous verbatim sentence on that exact page.
  if (!refused && candidates.length && !text.includes("[") && text.length < 1000) {
    const footer = /^([^\n]+[.!?])\s+\*?Источник: ([^,\n]+), страница (\d+)\*?\s*$/iu.exec(text);
    if (footer) {
      const [, sentence, title, page] = footer;
      const matches = candidates.filter(
        (s) =>
          !s.flagged &&
          s.page === Number(page) &&
          (s.documentTitle === title || s.documentTitle.replace(/\.pdf$/i, "") === title) &&
          sentence.length >= 15 &&
          s.content.split(/(?<=[.!?])\s+|\n+/u).some((line) => line.trim() === sentence),
      );
      if (matches.length === 1) text = sentence.slice(0, -1) + " [" + matches[0].n + "]" + sentence.slice(-1);
    }
  }
  const byNumber = new Map(candidates.map((source) => [source.n, source]));
  const used = new Map<number, CitationSource>();
  const parts: (string | CitationSource)[] = [];
  let cursor = 0;
  for (const match of text.matchAll(/\[([1-9]\d*)\]/g)) {
    const source = byNumber.get(Number(match[1]));
    if (!source || refused) continue;
    parts.push(text.slice(cursor, match.index), source);
    used.set(source.n, source);
    cursor = match.index + match[0].length;
  }
  parts.push(text.slice(cursor));
  return { parts, used: [...used.values()], other: candidates.filter((s) => !used.has(s.n)), refused };
}

// Only mark verbatim overlap. A paraphrase may have no matching text.
export function matchingPassage(content: string, claim: string) {
  const tokens = (s: string) => [...s.matchAll(/[\p{L}\p{N}]+(?:[:.,-]\d+)*/gu)];
  const words = tokens(content);
  const target = tokens(claim.slice(-500)).map((word) => word[0].toLowerCase());
  let best = "";
  for (let i = 0; i < words.length; i++) {
    for (let j = 0; j < target.length; j++) {
      let count = 0;
      while (words[i + count] && words[i + count][0].toLowerCase() === target[j + count]) count++;
      if (!count || (count === 1 && !/\d/.test(words[i][0]))) continue;
      const end = words[i + count - 1];
      const phrase = content.slice(words[i].index, end.index + end[0].length);
      const numeric = /\d/.test(phrase);
      if (numeric !== /\d/.test(best) ? numeric : phrase.length > best.length) best = phrase;
    }
  }
  return best;
}

// Keep the numbered reference when the answer paraphrases the source.
export function inlineFact(claim: string, content: string) {
  const match = matchingPassage(content, claim);
  if (!/\d/.test(match) || match.length > 36 || match.includes("\n")) return;
  const start = claim.toLowerCase().lastIndexOf(match.toLowerCase());
  if (start < 0) return;
  return {
    before: claim.slice(0, start),
    label: claim.slice(start, start + match.length),
    after: claim.slice(start + match.length).trimEnd(),
  };
}

export function followUps(sources: CitationSource[], question: string) {
  const content = sources.map((source) => source.content).join("\n");
  const suggestions = [];
  if (/опазд|опозд/i.test(content) && !/опазд|опозд/i.test(question))
    suggestions.push("Что будет при опоздании?");
  if (/при[её]м длится/i.test(content) && !/длит|минут/i.test(question))
    suggestions.push("Сколько длится приём?");
  for (const { heading } of sources) {
    if (heading && heading.length <= 45) suggestions.push("Что ещё в разделе «" + heading + "»?");
  }
  return [...new Set(suggestions)].filter((text) => text !== question).slice(0, 2);
}

export function messageText(parts: Array<{ type: string; text?: string }>) {
  return parts
    .filter((part) => part.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("");
}

export function citedNumbers(text: string) {
  return new Set([...text.matchAll(/\[(\d+)\]/g)].map((match) => Number(match[1])));
}

export function answerDeclines(text: string) {
  return text.toLowerCase().includes(NO_ANSWER);
}

/** Sources whose numbers actually appear in the answer. A refusal shows none. */
export function citedSources(text: string, sources: CitationSource[]) {
  if (!text.trim() || answerDeclines(text)) return [];
  const numbers = citedNumbers(text);
  return sources.filter((source) => numbers.has(source.n));
}
