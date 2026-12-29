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
