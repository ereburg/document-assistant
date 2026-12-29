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

// A standalone reporting heading can qualify the immediately following figure.
// Never carry it over an intervening sentence or an explicit period in the fact.
const reportHeading = /^(?:показатели|итоги|отч[её]т) за (?:год|квартал|месяц|неделю)[.:]?$/i;
// Accept only a bare metric and amount. A date or qualifier can change the period.
const bareFigure =
  /^(?:выручка|прибыль|убыток|доходы?|расходы?|оборот|продажи|затраты)\s*(?:составил[аио]?|[—–:-])?\s*\d[\d\s.,]*(?:₽|руб(?:ль|ля|лей)?|%|€|\$)?[.]?$/i;
export function withReportHeadings(parts: string[], original?: string) {
  if (!parts.some((part) => reportHeading.test(part))) return parts;
  const result: string[] = [];
  let offset = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const next = parts[i + 1];
    const start = original?.indexOf(part, offset) ?? -1;
    if (start >= 0) offset = start + part.length;
    if (reportHeading.test(part) && next && bareFigure.test(next)) {
      // Browser citations must be verbatim, including line breaks, for backup and highlighting.
      if (original !== undefined) {
        const end = original.indexOf(next, offset);
        if (start < 0 || end < 0 || original.slice(offset, end).trim()) {
          result.push(part);
          continue;
        }
        offset = end + next.length;
        result.push(original.slice(start, offset));
      } else result.push(part + " " + next);
      i++;
    } else result.push(part);
  }
  return result;
}

// A currency abbreviation before a number is part of the price.
export const sentenceBoundary = /\n+|(?<=[.!?])(?!(?<=руб\.)[ \t]+\d)\s+/iu;
export const rublePrefix = /(?:^|\s)руб(?:\.|лей|ля|ль)?\s*\d/i;

export function splitSentences(content: string) {
  return (
    withReportHeadings(
      content.split(sentenceBoundary).map((sentence) => sentence.replace(/\s+/g, " ").trim()),
    )
      // A short line can still be a complete tariff or opening-hours fact.
      .filter(
        (sentence) =>
          sentence.length > 24 ||
          rublePrefix.test(sentence) ||
          /\d\s*₽/.test(sentence) ||
          /\b(?:[01]?\d|2[0-3]):[0-5]\d\b/.test(sentence),
      )
  );
}

// A reporting interval is part of the fact. Check it on each candidate,
// including the final sentence selected from a longer server chunk.
export function reportingPeriod(question: string) {
  const period = question
    .match(/(?:^|\s)за\s+(квартал|год|месяц|неделю)(?=$|[\s?!.,;:])/i)?.[1]
    ?.toLowerCase();
  switch (period) {
    case "квартал":
      return /(?:^|[^а-я])(?:квартал|ежеквартал)|\bq[1-4]\b/i;
    case "год":
      return /(?:^|[^а-я])(?:год(?:а|у|ом|ов[а-я]*)?|ежегод[а-я]*)(?![а-я])/i;
    case "месяц":
      return /месяц|месячн/i;
    case "неделю":
      return /недел/i;
  }
}
