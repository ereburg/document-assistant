import { pageFragments } from "./passage";
import MiniSearch from "minisearch";
import { stemmer } from "@orama/stemmers/russian";
import { reportingPeriod, tokenize } from "@context/core/lexical";
import { pdfMatch } from "@context/core/pdf-match";
import type { Sheet, Turn, Citation } from "./model";

type DocumentText = { id: string; pages: Sheet[] };
// Fold irregular forms and short groups of equivalent terms on both sides
// of the index. Keep the original text for citation and coordinate checks.
const equivalents = new Map<string, string>();
for (const group of [
  "вернуть вернут возврат возвращать возвращают",
  "отправить отправляют присылают",
  "отмена отменить отменять аннулировать",
  "опоздать опоздание опаздывает опаздывать",
  "дети ребенок ребенка",
  "бронь бронирование забронировать бронировать",
  "станок станка",
  "заявка заявок",
  "открытие откроется открывается",
  "оплата оплатить заплатить",
  "деталь детали",
  "длительность продолжительность длится",
  "формат расширение",
  "код идентификатор шифр индекс",
  "исключить исключают убрать",
  "газировка газированная",
  "еда пища",
  "сутки накануне",
  "исключения кроме",
  "дней день дня",
  "приема визит визита консультация",
]) {
  const keys = group.split(" ").map(stemmer);
  for (const key of keys) equivalents.set(key, keys[0]);
}
function terms(text: string) {
  const normalized = text
    .toLowerCase()
    .replaceAll("ё", "е")
    .replace(/перв(ый|ого|ому|ом) (?=визит|прием|консультац)/g, "первичный ")
    .replace(/втор(ой|ого|ому|ом) (?=визит|прием|консультац)/g, "повторный ")
    .replace(/ультразвуков[а-я]+ исследован[а-я]+/g, "узи")
    .replace(/домашн[а-я]+ визит[а-я]*/g, "выезд на дом")
    .replace(/внутри /g, "в пределах ")
    .replace(/без оплаты/g, "бесплатно")
    .replace(/за день до /g, "за сутки до ")
    .replace(/(?:нельзя|можно|разрешено|запрещено) есть(?=\s|[.?!,]|$)/g, "еда");
  return [
    ...new Set(
      tokenize(normalized)
        .map((word) => {
          if (/^запис(ь|и|ью|ей|ям|ями|ях)$/.test(word)) return "запис";
          if (word === "прием") return word;
          // The stemmer removes the final н in -ан but keeps it in -аном.
          const noun = word.replace(/ан(?:ом|у|ами|ах|ам|ов|ы|е|а)$/, "ан");
          const key = stemmer(noun.replace(/ею$/, "ея"));
          return equivalents.get(key) ?? key;
        })
        .filter(Boolean),
    ),
  ];
}

// Compute the requested type once. A price, a time and a quantity can all
// mention the same object without answering the same question.
const date = /(?:^|\s)(?:какого числа|какое число|дат[ауые])(?:\s|[?.!]|$)/;
const price =
  /(?:^|\s)(?:стоит|стоят|стоимость|цен[ауые]|сколько (?:возьмут|берут|платить|платят)|обойдется|заплачу|заплатить|сколько рублей|сумм[ауые]|к оплате)(?=[\s?.!,]|$)/;
const seasons = [
  /(?:^|\s)зим(?:ой|у|а|н)/i,
  /(?:^|\s)вес(?:ной|ну|на|енн)/i,
  /(?:^|\s)лет(?:ом|о|н)/i,
  /(?:^|\s)осен(?:ью|ь|н)/i,
];
function evidence(query: string) {
  const checks: RegExp[] = [];
  const period = reportingPeriod(query);
  if (period) checks.push(period);
  // Quoted names must occur as a phrase. A shared noun is not an alias.
  for (const match of query.matchAll(/«([^»]+)»|"([^"]+)"/gu)) {
    const name = (match[1] ?? match[2]).match(/[\p{L}\d]+/gu);
    if (name?.length)
      checks.push(
        new RegExp(
          "(?:^|[^\\p{L}\\d])" + name.join("\\s+").replaceAll("е", "[её]") + "(?=$|[^\\p{L}\\d])",
          "iu",
        ),
      );
  }
  if (price.test(query))
    checks.push(/(?:\d\s*(?:[₽$€]|руб|р\.)|(?:[₽$€]|(?:^|\s)руб(?:\.|лей|ля|ль)?)\s*\d|бесплат)/i);
  if (
    !price.test(query) &&
    /во сколько|(?:какое|какого) врем|до которого часа|до скольки(?=\s|[?.!]|$)/.test(query)
  )
    checks.push(
      /\d{1,2}:\d\d|(?:^|\s)(?:в|с|до|после)\s+\d{1,2}(?:\.\d\d|\s+час)|утром|вечером|полдень|полночь/i,
    );
  // A daily schedule says nothing about seasonal availability.
  for (const period of seasons) if (period.test(query)) checks.push(period);
  // Opening and closing times can both mention the same counter.
  if (/закрыва|закрыти|заканчива|заверша/.test(query))
    checks.push(/закры|заканчива|конец|заверша|до\s+\d|\d\s*[-–—]\s*\d/i);
  if (/открыва|открыти|начинае|начнет/.test(query))
    checks.push(/откры|начал|начн|начина|(?:^|\s)с\s+\d|\d\s*[-–—]\s*\d/i);
  if (/сколько раз/.test(query)) checks.push(/(?:^|\s)раз(?:а)?(?:\s|[.,]|$)|дважды|трижды|однократно/i);
  if (query.startsWith("когда "))
    checks.push(
      /\d[:.]\d|утром|вечером|ежеднев|будн|выходн(?:ым|ые|ой|ых)|(?:^|\s)с\s+\d{1,2}\s+до\s+\d{1,2}(?!\d)|(?:в течение|через)\s+\d+\s+(?:рабочих\s+)?(?:дн|день|час|минут|недел)|понедельник|вторник|сред[ау]|четверг|пятниц|суббот|воскресен|январ|феврал|март|апрел|мая|июн|июл|август|сентябр|октябр|ноябр|декабр|\d+[./-]\d+/i,
    );
  if (/телефон|позвонить/.test(query))
    checks.push(/(?:телефон|тел\.|звон|\+\d).*?(?:\d[ ()-]*){5}|(?:\d[ ()-]*){10}/i);
  if (/адрес/.test(query)) checks.push(/адрес|улиц|ул\.|проспект|переул/i);
  if (/процент/.test(query)) checks.push(/%|процент/i);
  if (
    /как долго|сколько (?:рабочих )?(?:час|минут|дн)|длится|длительность|продолжительность|сколько времени|перерыв между/.test(
      query,
    )
  )
    checks.push(/час|минут|дн[яе]|день|суток|(?:^|\s)недел|месяц|лет|год|\d:\d/i);
  if (/в какой день|по каким дням/.test(query))
    checks.push(
      /понедельник|вторник|сред[ау]|четверг|пятниц|суббот|воскресен|выходн|будн|ежеднев|\d+ (?:январ|феврал|марта|апрел|мая|июн|июл|август|сентябр|октябр|ноябр|декабр)|\d+[./-]\d+/i,
    );
  if (date.test(query))
    checks.push(
      /\d{1,2}[./-]\d{1,2}|\d{4} год|январ|феврал|марта|апрел|мая|июн|июл|август|сентябр|октябр|ноябр|декабр/i,
    );
  return checks;
}

export function isOverview(question: string) {
  return /^(?:о чем (?:этот |эти |все )?документ(?:ы)?|(?:краткий )?обзор(?: документа| документов)?|что в документах)[?!. ]*$/.test(
    question.toLowerCase().trim().replaceAll("ё", "е"),
  );
}

// These words request a price, but don't identify what is being priced.
// Never drop an unknown product just because the index has no postings for it.
const priceWords = new Set(
  terms(
    "какова укажите подскажите пожалуйста сколько стоит стоят стоимость цена сумма возьмут заплачу обойдется берут рублей тариф всего нужно итого платить платят",
  ),
);
const dateWords = new Set(terms("какого числа дата идет когда укажите пожалуйста"));
const weekdays = /^(?:понедельник|вторник|сред|четверг|пятниц|суббот|воскресен)$/;
const place = /(?:^|\s)(?:в|на|у|по|к) |кабинет|этаж|зал[аеу]|адрес|возле|рядом/i;
type Ranked = { row: number; rank: number; matches: number; coverage: number };

export function buildSearch(documents: DocumentText[]) {
  const rows = documents.flatMap((doc) =>
    doc.pages.flatMap((sheet, i) =>
      pageFragments(sheet).map((line) => ({
        id: doc.id,
        page: i + 1,
        quote: line.trim(),
        sheet,
      })),
    ),
  );
  const index = new MiniSearch({ fields: ["quote"], tokenize: terms });
  index.addAll(rows.map(({ quote }, id) => ({ quote, id })));
  const pageTerms = new WeakMap<Sheet, Set<string>>();
  function onPage(sheet: Sheet, word: string) {
    let keys = pageTerms.get(sheet);
    if (!keys) {
      keys = new Set(terms(sheet.text));
      pageTerms.set(sheet, keys);
    }
    return keys.has(word);
  }
  const valid = new Map<number, boolean>();
  function unique(i: number) {
    const { sheet, quote } = rows[i];
    if (!valid.has(i)) valid.set(i, !!pdfMatch([sheet.text], quote).length);
    return valid.get(i);
  }
  function citation(i: number, score: number): Citation {
    const { id, page, quote } = rows[i];
    return { id, hit: { page, quote, score } };
  }
  function overview(scope?: string) {
    const result: Citation[] = [];
    const ids = new Set<string>();
    // Prefer concrete facts over front matter, keeping document order within each pass.
    for (const numeric of [true, false]) {
      for (const [i, row] of rows.entries()) {
        if (/(?:^|\s)\d/.test(row.quote) !== numeric) continue;
        if (
          (scope && scope !== row.id) ||
          (!scope && documents.length > 1 && ids.has(row.id)) ||
          row.quote.startsWith("#") ||
          row.quote.length < 14 ||
          !unique(i)
        )
          continue;
        result.push(citation(i, 1));
        ids.add(row.id);
        if (result.length === 3) return result;
      }
    }
    return result;
  }
  return (question: string, scope?: string, previous?: Turn): Citation[] => {
    const query = question.toLowerCase().trim().replaceAll("ё", "е");
    if (isOverview(query)) return overview(scope);
    const words = terms(query);
    if (!words.length) return [];
    if (
      previous?.choices &&
      !previous.source &&
      words.length <= 3 &&
      /^(?:а |за |из |в |по |[а-я]+[?!.]*$)/.test(query) &&
      !evidence(query).length
    ) {
      const selected = previous.choices.filter(({ id, hit }) => {
        if (scope && scope !== id) return false;
        const tokens = terms(hit.quote);
        return words.every((w) => tokens.includes(w));
      });
      if (selected.length) return selected;
    }
    const follow =
      previous?.source && /^а\s/.test(query) && words.length <= 3 && (!scope || scope === previous.source.id)
        ? previous
        : undefined;
    const context = follow?.question ?? "";
    const strict = /^есть ли |^кто /.test(query) || follow;
    const constraints = strict ? words.filter((w) => !(w === "запрет" && words.includes("исключен"))) : [];
    const intent = (query + " " + context.toLowerCase()).replaceAll("ё", "е").trim();
    const checks = evidence(intent);
    // Keep the named service when a follow-up changes just the visit type.
    const priced = price.test(intent);
    const service =
      priced && intent.match(/(?:прием[ау]?|визит[ау]?|консультаци[яию]) (?:к )?([а-я]{3,})/)?.[1];
    const specialist =
      service && !/^(?:стоит|стоил|длит|руб|минут|для|врач$)/.test(service) && terms(service)[0];
    const owner = query.match(/^как(?:о[йе]|ая) .+? у (.+)/)?.[1];
    const subject = owner ? terms(owner) : [];
    const results = index.search(intent, { filter: (r) => !scope || rows[r.id].id === scope });
    const required = words.filter((w) => results.some((r) => r.terms.includes(w)));
    const location = /^(?:где|куда)\s/.test(query);
    // A venue can be in a heading elsewhere on this page. The service itself
    // must still be in the quoted line, not just somewhere in the document.
    const venue = priced && query.match(/\sв\s+([а-я]+)[?.!]*$/)?.[1];
    const venueTerm = venue && terms(venue)[0];
    const qualifiers = words.filter(
      (w) =>
        weekdays.test(w) ||
        (priced && !priceWords.has(w) && w !== "оплат") ||
        (date.test(intent) && !dateWords.has(w)),
    );
    const candidates: Ranked[] = [];
    for (const result of results) {
      const { id, quote } = rows[result.id];
      if (subject.length && !subject.some((word) => result.terms.includes(word))) continue;
      if (specialist && !result.terms.includes(specialist)) continue;
      const supported = qualifiers.every((word) => {
        if (result.terms.includes(word)) return true;
        if (priced && word === "билет" && /(?:^|\s)вход(?:а|ной)?\s/i.test(quote)) return true;
        return (
          word === venueTerm &&
          qualifiers.some((term) => result.terms.includes(term)) &&
          onPage(rows[result.id].sheet, word)
        );
      });
      if (!supported) continue;
      if (priced && words.includes("оплат") && !result.terms.includes("оплат")) continue;
      if (query.startsWith("куда ") && !place.test(quote)) continue;
      const matches = words.filter((w) => result.terms.includes(w)).length;
      if (!matches || matches * 2 < required.length || checks.some((check) => !check.test(quote))) continue;
      if (constraints.some((word) => !result.terms.includes(word))) continue;
      // Require the requested attribute, not just the object named after it.
      if (
        /^како[йе] |^какая /.test(query) &&
        words.length > 1 &&
        !result.terms.includes(words[0]) &&
        !/^(?:номер|день|время|документ|крайн|тариф|процент|перерыв|сумма|дат[ауые]|цена)/.test(
          query.split(" ")[1],
        )
      )
        continue;
      if (words.length > 1 && query.startsWith("где находится ") && !result.terms.includes(words[1]))
        continue;
      if (quote.startsWith("#") && matches < words.length && !query.includes("называется")) continue;
      if (
        /₽/.test(quote) &&
        /перед|подготов|натощак|есть|пить|длится|времени|продукт|накануне|едой/.test(query)
      )
        continue;
      // For a location, prefer the action and its place over a line merely
      // describing the same object (for example a storage period).
      const where = location && place.test(quote);
      const rank =
        result.score *
        (where ? 2 : 1) *
        (matches === required.length ? 1.5 : 1) *
        (quote.startsWith("#") ? (query.includes("называется") ? 3 : 0.04) : 1) *
        (follow?.source?.id === id ? 2 : 1) *
        matches;
      const coverage = priced ? qualifiers.length : matches;
      candidates.push({ row: result.id, rank, matches, coverage });
    }
    // A slightly higher term frequency is not evidence that a different
    // document's amount is wrong. Compare coverage before choosing a source.
    candidates.sort((a, b) => b.coverage - a.coverage || b.rank - a.rank);
    const best = candidates.find((c) => unique(c.row));
    if (!best) return [];
    // A single keyword may match both a title and an incidental mention.
    // Keep distinct full multi-term matches regardless of line length.
    // For weaker matches only near ties (within 25%) warrant a choice.
    const minRank = priced || (words.length > 1 && best.matches === words.length) ? 0 : best.rank * 0.75;
    // Identical excerpts (e.g. PDF and text copies) are one answer.
    const distinct = new Map<string, Citation>();
    for (const { row, matches, coverage, rank } of candidates) {
      if (coverage !== best.coverage || rank < minRank) continue;
      const { quote, id } = rows[row];
      const existing = distinct.get(quote);
      if (existing && (existing.id < id || (existing.id === id && existing.hit.page <= rows[row].page)))
        continue;
      if (unique(row)) distinct.set(quote, citation(row, matches));
    }
    const hits = [...distinct.values()];
    if (hits.length === 1) return hits;
    return hits.sort(
      (a, b) =>
        a.id.localeCompare(b.id, "ru") ||
        a.hit.page - b.hit.page ||
        a.hit.quote.localeCompare(b.hit.quote, "ru"),
    );
  };
}
