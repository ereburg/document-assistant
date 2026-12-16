import { NO_ANSWER } from "./no-answer";
import type { CitationSource } from "@/entities/source/@x/chat-message";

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
