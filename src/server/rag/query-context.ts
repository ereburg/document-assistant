import type { UIMessage } from "ai";
import { z } from "zod";

const FOLLOW_UP =
  /^(не понял|не поняла|подробнее|детальнее|объясни проще|расскажи подробнее|расскажи еще|уточни|а что там|и что дальше|почему так)$/;

const OVERVIEW_SHORT = /^(а )?что там( есть)?$/;
const OVERVIEW_CATALOG =
  /^(что есть в (загруженных )?(документах|файлах|базе)|что в (загруженных )?(документах|файлах|базе)|какие документы( есть| загружены)?|о чем (эти )?документы|обзор документов|что содержится в (документах|файлах|базе)|что лежит в (документах|файлах|базе))$/;

const chunkIdSchema = z.uuid();
const CITATION_LIMIT = 8;
const FOLLOW_UP_MAX = 40;
const OVERVIEW_MAX = 80;

function messageText(message: UIMessage) {
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("\n")
    .trim();
}

export function userTexts(messages: UIMessage[]) {
  return messages
    .filter((message) => message.role === "user")
    .map(messageText)
    .filter(Boolean);
}

export function normalizeUtterance(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replaceAll("ё", "е")
    .replace(/[?!.,;:…]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isOverviewQuestion(text: string) {
  const normalized = normalizeUtterance(text);
  if (!normalized || normalized.length > OVERVIEW_MAX) return false;
  return OVERVIEW_SHORT.test(normalized) || OVERVIEW_CATALOG.test(normalized);
}

export function isFollowUpQuestion(text: string) {
  const normalized = normalizeUtterance(text);
  if (!normalized || normalized.length > FOLLOW_UP_MAX) return false;
  return FOLLOW_UP.test(normalized);
}

export function previousSubstantiveQuestion(messages: UIMessage[]): string | null {
  const texts = userTexts(messages);
  for (let index = texts.length - 2; index >= 0; index -= 1) {
    const text = texts[index] ?? "";
    if (!isFollowUpQuestion(text) && !isOverviewQuestion(text)) return text;
  }
  return null;
}

export function buildRetrievalQuery(messages: UIMessage[]) {
  const texts = userTexts(messages);
  const latest = texts.at(-1) ?? "";
  if (texts.length < 2) return latest;
  if (!isFollowUpQuestion(latest) && !isOverviewQuestion(latest)) return latest;
  const previous = previousSubstantiveQuestion(messages);
  if (!previous) return latest;
  return `${previous}\n${latest}`.slice(0, 500);
}

export function previousCitationChunkIds(messages: UIMessage[]): string[] {
  for (const message of [...messages].reverse()) {
    if (message.role !== "assistant") continue;
    const part = message.parts.find((item) => item.type === "data-citations");
    if (!part || !("data" in part) || !Array.isArray(part.data) || part.data.length === 0) continue;
    const ids: string[] = [];
    for (const item of part.data) {
      if (!item || typeof item !== "object" || !("chunkId" in item)) continue;
      const parsed = chunkIdSchema.safeParse(item.chunkId);
      if (!parsed.success || ids.includes(parsed.data)) continue;
      ids.push(parsed.data);
      if (ids.length === CITATION_LIMIT) break;
    }
    return ids;
  }
  return [];
}
