import type { UIMessage } from "ai";
import type { CitationSource } from "./types";

const FOLLOW_UP =
  /не понял|не поняла|подробнее|детальнее|объясни проще|расскажи ещ[её]|уточни|а что там|и что дальше|почему так/i;

const OVERVIEW =
  /что там есть|что есть в|что в (загруженных )?документ|какие документы|о ч[её]м документ|обзор документ|что содержится|что лежит в/i;

export function messageText(message: UIMessage) {
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("\n")
    .trim();
}

export function userTexts(messages: UIMessage[]) {
  return messages.filter((message) => message.role === "user").map(messageText).filter(Boolean);
}

export function isOverviewQuestion(text: string) {
  return OVERVIEW.test(text.trim());
}

export function isFollowUpQuestion(text: string) {
  const trimmed = text.trim();
  if (FOLLOW_UP.test(trimmed)) return true;
  const words = trimmed.split(/\s+/).filter(Boolean);
  return words.length > 0 && words.length <= 3 && trimmed.length <= 32 && /^(а|и|ну|так)\b/i.test(trimmed);
}

export function previousSubstantiveQuestion(messages: UIMessage[]) {
  const texts = userTexts(messages);
  for (let index = texts.length - 2; index >= 0; index -= 1) {
    const text = texts[index] ?? "";
    if (!isFollowUpQuestion(text) && !isOverviewQuestion(text)) return text;
  }
  return texts.at(-2) ?? "";
}

export function buildRetrievalQuery(messages: UIMessage[]) {
  const texts = userTexts(messages);
  const latest = texts.at(-1) ?? "";
  if (texts.length < 2) return latest;
  if (!isFollowUpQuestion(latest) && !isOverviewQuestion(latest)) return latest;
  const previous = previousSubstantiveQuestion(messages);
  return `${previous}\n${latest}`.slice(0, 500);
}

export function previousCitationSources(messages: UIMessage[]): CitationSource[] {
  for (const message of [...messages].reverse()) {
    if (message.role !== "assistant") continue;
    const part = message.parts.find((item) => item.type === "data-citations");
    if (part && "data" in part && Array.isArray(part.data) && part.data.length > 0) {
      return part.data as CitationSource[];
    }
  }
  return [];
}
