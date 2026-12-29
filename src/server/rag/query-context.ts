import type { UIMessage } from "ai";
import { z } from "zod";

const FOLLOW_UP =
  /^(?:(?:я )?(?:так и |все еще )?не (?:совсем |до конца )?(?:понял[аи]?|понимаю|ясно|понятно)|мне непонятно|непонятно|(?:можно |давай )?(?:подробнее|поподробнее|детальнее|проще|еще раз)|(?:поясни|объясни|расскажи|повтори|уточни)(?:те)?(?: это)?(?: проще| попроще| подробнее| еще| еще раз| другими словами| простыми словами)?|что это значит|и что дальше|почему так)$/;
const SUMMARY =
  /^(?:(?:покажи|сделай|дай|составь) )?(?:(?:краткий )?обзор|(?:краткую )?сводку|список|содержание) (?:по )?(?:моих |моим |всех |всем |загруженных |загруженным )?(?:документ(?:а|ов|ам|у)|файл(?:а|ов|ам|у))$/;
const CONTENTS =
  /^(?:что (?:есть |содержится |написано )?в (?:моих |этих |этом |загруженных )?(?:файле|файлах|документе|документах)|о чем (?:этот |эти |мои )?(?:файл|файлы|документ|документы)|какие (?:файлы|документы)(?: (?:я загрузил[а]?|загружены|доступны|у меня есть))?)$/;

function intentText(text: string) {
  return normalizeUtterance(text)
    .replace(/^(?:пожалуйста |можешь |можете )/, "")
    .replace(/ пожалуйста$/, "");
}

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
  const normalized = intentText(text);
  if (!normalized || normalized.length > OVERVIEW_MAX) return false;
  return (
    OVERVIEW_SHORT.test(normalized) ||
    OVERVIEW_CATALOG.test(normalized) ||
    SUMMARY.test(normalized) ||
    CONTENTS.test(normalized)
  );
}

export function isFollowUpQuestion(text: string) {
  const normalized = intentText(text);
  if (!normalized || normalized.length > FOLLOW_UP_MAX) return false;
  return FOLLOW_UP.test(normalized);
}

export function chatIntent(messages: UIMessage[]) {
  const latest = userTexts(messages).at(-1) ?? "";
  if (OVERVIEW_SHORT.test(intentText(latest)) && previousSubstantiveQuestion(messages)) return "context";
  if (isOverviewQuestion(latest)) return "overview";
  return isFollowUpQuestion(latest) ? "context" : "question";
}

export function previousSubstantiveQuestion(messages: UIMessage[]): string | null {
  const texts = userTexts(messages);
  for (let index = texts.length - 2; index >= 0; index -= 1) {
    const text = texts[index] ?? "";
    if (!isFollowUpQuestion(text) && !isOverviewQuestion(text)) return text;
  }
  return null;
}

export function previousCitationChunkIds(messages: UIMessage[]): string[] {
  for (const message of [...messages].reverse()) {
    if (message.role !== "assistant") continue;
    const part = message.parts.find((item) => item.type === "data-citations");
    if (!part || !("data" in part) || !Array.isArray(part.data) || part.data.length === 0) return [];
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
