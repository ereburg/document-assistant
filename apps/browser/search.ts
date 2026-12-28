import MiniSearch from "minisearch";
import { stemmer } from "@orama/stemmers/russian";
import { tokenize } from "@context/core/lexical";
import { pdfMatch } from "@context/core/pdf-match";
import type { Sheet, Turn, Citation } from "./model";

type DocumentText = { id: string; pages: Sheet[] };
export function fragments(text: string) {
  return text
    .split(/\n+|(?<=[.!?])\s+/u)
    .map((line) => line.trim())
    .filter(Boolean);
}
// Fold irregular forms and short groups of equivalent terms on both sides
// of the index. Keep the original text for citation and coordinate checks.
const equivalents = new Map<string, string>();
for (const group of [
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
    .replace(/без оплаты/g, "бесплатно")
    .replace(/за день до /g, "за сутки до ")
    .replace(/(?:нельзя|можно|разрешено|запрещено) есть(?=\s|[.?!,]|$)/g, "еда");
  return [
    ...new Set(
      tokenize(normalized)
        .map((word) => {
          if (/^запис(ь|и|ью|ей|ям|ями|ях)$/.test(word)) return "запис";
          if (word === "прием") return word;
          const key = stemmer(word);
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
  /(?:^|\s)(?:стоит|стоимость|цен[ауые]|сколько возьмут|обойдется|заплачу|сколько рублей|сумма|к оплате)(?=[\s?.!,]|$)/;
function evidence(query: string) {
  const checks: RegExp[] = [];
  if (price.test(query)) checks.push(/[₽$€]|руб|бесплат/i);
  if (/телефон|позвонить/.test(query))
    checks.push(/(?:телефон|тел\.|звон|\+\d).*?(?:\d[ ()-]*){5}|(?:\d[ ()-]*){10}/i);
  if (/адрес/.test(query)) checks.push(/адрес|улиц|ул\.|проспект|переул/i);
  if (/процент/.test(query)) checks.push(/%|процент/i);
  if (
    /сколько (?:рабочих )?(?:час|минут|дн)|длится|длительность|продолжительность|сколько времени|перерыв между/.test(
      query,
    )
  )
    checks.push(/час|минут|дн[яе]|день|суток|недел|месяц|лет|год|\d:\d/i);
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

export function buildSearch(documents: DocumentText[]) {
  const rows = documents.flatMap((doc) =>
    doc.pages.flatMap((sheet, i) =>
      (sheet.chunks ?? fragments(sheet.text)).map((line) => ({
        id: doc.id,
        page: i + 1,
        quote: line.trim(),
        sheet,
      })),
    ),
  );
  const index = new MiniSearch({ fields: ["quote"], tokenize: terms });
  index.addAll(rows.map(({ quote }, id) => ({ quote, id })));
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
    if (
      /^(?:о чем (?:этот |эти |все )?документ(?:ы)?|(?:краткий )?обзор(?: документа| документов)?|что в документах)[?!. ]*$/.test(
        query,
      )
    )
      return overview(scope);
    const words = terms(query);
    if (!words.length) return [];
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
    // A qualifier found elsewhere cannot be silently dropped from a price or date.
    const qualifiers =
      priced || date.test(intent)
        ? required.filter(
            (w) => !/^(?:цен|сто$|стоим|рубл|тариф|сумм|оплат|прием|исследован|числ|дат)/.test(w),
          )
        : [];
    let best = 0;
    let winner: Citation | undefined;
    for (const result of results) {
      const { id, quote } = rows[result.id];
      if (subject.length && !subject.some((word) => result.terms.includes(word))) continue;
      if (specialist && !result.terms.includes(specialist)) continue;
      if (qualifiers.some((w) => !result.terms.includes(w))) continue;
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
      const where =
        query.startsWith("где ") && /(?:^|\s)(?:в|на|у|по) |кабинет|этаж|зал[аеу]|адрес/i.test(quote);
      const rank =
        result.score *
        (where ? 2 : 1) *
        (matches === required.length ? 1.5 : 1) *
        (quote.startsWith("#") ? (query.includes("называется") ? 3 : 0.04) : 1) *
        (follow?.source?.id === id ? 2 : 1) *
        matches;
      if (rank > best && unique(result.id)) {
        best = rank;
        winner = citation(result.id, matches);
      }
    }
    return winner ? [winner] : [];
  };
}
