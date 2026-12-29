import { reportingPeriod, rublePrefix, sentenceBoundary, tokenize } from "@context/core/lexical";

// Scores from different embedding providers and RRF are not comparable.
// Check the requested attribute on the actual passage, before merging ranks.
// Keep expansions narrow and use them only when exact full-text search misses.
const synonyms: [RegExp, string][] = [
  [/залог[а-я]*/, "депозит депозита"],
  [/депозит[а-я]*/, "залог"],
  [/(?:за)?брониров[а-я]*|заброниру[а-я]*/, "бронь бронирование"],
  [/(?:на)?писать|связаться/, "пишите почта"],
  [/отменить/, "отмена"],
  [/ребен[а-я]*/, "дети"],
  [/визит[а-я]*/, "прием посещение"],
];
export function alternativeTerms(question: string) {
  const words = question
    .toLowerCase()
    .replaceAll("ё", "е")
    .split(/[^а-я]+/);
  return synonyms
    .filter(([pattern]) => words.some((w) => w.match(pattern)?.[0] === w))
    .map(([, value]) => value)
    .join(" ");
}

const money =
  /(?:[₽$€£¥]|\d[\d\s.,]{0,20}\s*(?:руб|р\.|долл|евро|usd|eur|rub)|бесплат|безвозмезд|без оплаты|(?:цен[аы]|стоимость|тариф)\D{0,15}\d)/;
const attributes: [RegExp, RegExp][] = [
  [/гаранти[а-я]*/, /гаранти/],
  [/инн/, /(?:^|[^а-я])инн(?:$|[^а-я])|идентификационн[а-я]* номер налогоплательщика/],
  [/мрт/, /(?:^|[^а-я])мрт(?:$|[^а-я])|магнитно[ -]резонанс/],
  [/(?:штраф[аыу]?|пен[ия]|неустойк[ауи])/, /штраф|пен[ия]|неустойк|санкци/],
  [/(?:марк[аиу]|бренд[а]?|производител[ья])/, /марк[аиу]|бренд|производител|изготовител|модель/],
  [/скидк[аиуе]/, /скидк|снижени[ея] цен|дисконт|экономи|%/],
  [/абонемент[а-я]*/, /абонемент|подписк/],
  [/(?:телефон[ау]?|позвонить|дозвониться)/, /телефон|позвон|звон[кои]|тел\.|(?:\d[\s()+-]*){7}/],
  [
    /(?:адрес|адресу)/,
    /адрес|@|https?:|улиц|переул|проспект|набережн|шоссе|площад|(?:^|\s)(?:ул|пр|д|г|пер)\./,
  ],
  [/(?:email|e-mail|почт[ауы])/, /почт|email|e-mail|@/],
];
const days = ["понедельник", "вторник", "сред", "четверг", "пятниц", "суббот", "воскресен"];
const months = "января февраля марта апреля мая июня июля августа сентября октября ноября декабря".split(" ");
function calendarConstraint(text: string) {
  const date = text.match(/(?:^|\s)(\d{1,2}) ([а-я]+)(?:\s|$)/);
  const month = date ? months.indexOf(date[2]) + 1 : 0;
  if (date && month)
    return new RegExp(`(?:^|\\D)0?${Number(date[1])}(?:\\s+${date[2]}|[./-]0?${month}(?!\\d))`);
  const words = text.split(" ");
  const day = days.findIndex((stem) =>
    words.some((word, i) => word.startsWith(stem) && ["в", "по", "на"].includes(words[i - 1])),
  );
  if (day >= 0)
    return new RegExp(
      days[day] + "|ежедневно|каждый день|без выходных|" + (day < 5 ? "будн|рабочим дням" : "выходн"),
    );
}
const prefix = (token: string) =>
  token.slice(0, token.length <= 4 ? token.length : Math.min(6, token.length - 1));
const generic =
  /^(?:этот|этом|принима|можно|находится|располож|является|указан|какого|котор|будет|нужно|нужен|требуется|скольких|работает|используется|называется|пациент|клиник|документ)/;
const names = /(?:называется|название|наименование|заголовок)/;
export function evidenceFor(question: string) {
  const text = question
    .toLowerCase()
    .replaceAll("ё", "е")
    .replace(/[?!,:;«»"().]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = text.split(" ");
  const required = attributes
    .filter(([trigger]) => words.some((word) => word.match(trigger)?.[0] === word))
    .map(([, pattern]) => pattern);
  const asksPrice =
    /(?:^|\s)(?:сколько (?:стоит|стоят|заплачу|рублей)|во сколько обойдется|цен[ауые]|стоимост[ьи])(?:\s|$)/.test(
      text,
    );
  const amount = text.match(
    /(?:размер|сумма|величина) (депозита|залога|аванса|платежа|взноса|комиссии|выплаты|штрафа)/,
  );
  const calendar = calendarConstraint(text);
  const period = reportingPeriod(text);
  const topics = tokenize(text)
    .filter((word) => !generic.test(word))
    .map(prefix);
  const priceTopics = asksPrice
    ? [
        ...tokenize(text).filter(
          (word) =>
            !generic.test(word) &&
            !/^(?:цена|цену|цены|цене|стоимост[ьи]|стоит|стоят|рублей|обойдется|заплачу|какова|каковы|укажите|одного|берут|столько)$/.test(
              word,
            ),
        ),
        ...tokenize(alternativeTerms(text)),
      ].map(prefix)
    : [];
  const askName = names.test(text);
  const existence = /^(?:есть ли|имеется ли|где находится|где расположен)/.test(text);
  return (content: string, heading: string | null, title: string) => {
    const body = content.toLowerCase().replaceAll("ё", "е");
    if (required.some((pattern) => !pattern.test(body))) return false;
    if (
      asksPrice &&
      !body
        .split(sentenceBoundary)
        .some(
          (line) =>
            (money.test(line) || rublePrefix.test(line)) &&
            (!priceTopics.length ||
              priceTopics.some(
                (word) => line.includes(word) || heading?.toLowerCase().replaceAll("ё", "е").includes(word),
              )),
        )
    )
      return false;
    if (
      amount &&
      !body
        .split(sentenceBoundary)
        .some(
          (line) =>
            (line.includes(prefix(amount[1])) ||
              (/^(депозита|залога)$/.test(amount[1]) && /депозит|залог/.test(line))) &&
            (money.test(line) || rublePrefix.test(line) || /\d\s*%/.test(line)),
        )
    )
      return false;
    if (calendar && !calendar.test(body)) return false;
    if (period && !period.test(body)) return false;
    if (askName) return true;
    if (existence && topics.length && !topics.some((word) => body.includes(word))) return false;
    const label = ((heading ?? "") + " " + title.replace(/\.[^.]+$/, "")).toLowerCase().replaceAll("ё", "е");
    const details = topics.filter((word) => !label.includes(word));
    // An organisation's name alone is not evidence for a detail about it.
    if (
      (existence || /[«"]/.test(label)) &&
      details.length &&
      details.length < topics.length &&
      !details.some((word) => body.includes(word)) &&
      !required.length
    )
      return false;
    return true;
  };
}
