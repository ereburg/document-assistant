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
function terms(text: string) {
  return [
    ...new Set(
      tokenize(
        text
          .toLowerCase()
          .replaceAll("ё", "е")
          .replace(/перв(ый|ого|ому|ом) (?=визит|прием)/g, "первичный ")
          .replace(/втор(ой|ого|ому|ом) (?=визит|прием)/g, "повторный "),
      )
        .map((word) => {
          if (/^запис(ь|и|ью|ей|ям|ями|ях)$/.test(word)) return "запис";
          if (word === "прием") return word;
          if (word.startsWith("визит")) return "прием";
          return stemmer(word);
        })
        .filter(Boolean),
    ),
  ];
}

function supported(query: string, quote: string) {
  if (
    /(?:^|\s)(?:стоит|стоимость|цен[ауые]|сколько возьмут|обойдется)/.test(query) &&
    !/[₽$€]|руб|бесплат/i.test(quote)
  )
    return false;
  if (/телефон|позвонить/.test(query) && !/(?:\d[ ()-]*){5}/.test(quote)) return false;
  if (/адрес/.test(query) && !/адрес|улиц|ул\.|проспект|переул/i.test(quote)) return false;
  return true;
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
        if (/\d/.test(row.quote) !== numeric) continue;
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
    // A named service must be present in a tariff. Generic words alone can match every price.
    const pricedService = query.match(/^сколько стоит (?:первичный |повторный )?прием ([а-я]+)[?!. ]*$/)?.[1];
    const specialist = pricedService && terms(pricedService)[0];
    const results = index.search(query + " " + context, { filter: (r) => !scope || rows[r.id].id === scope });
    const required = words.filter((w) => results.some((r) => r.terms.includes(w)));
    let best = 0;
    let winner: Citation | undefined;
    for (const result of results) {
      const { id, quote } = rows[result.id];
      if (specialist && !result.terms.includes(specialist)) continue;
      const matches = words.filter((w) => result.terms.includes(w)).length;
      if (!matches || matches * 2 < required.length || !supported(query + " " + context.toLowerCase(), quote))
        continue;
      if ((/^есть ли |^кто /.test(query) || follow) && matches < words.length) continue;
      // Require the requested attribute, not just the object named after it.
      if (
        /^како[йе] |^какая /.test(query) &&
        words.length > 1 &&
        !result.terms.includes(words[0]) &&
        !/^(?:номер|день|время|документ|крайн|тариф|процент|перерыв)/.test(query.split(" ")[1])
      )
        continue;
      if (words.length > 1 && query.startsWith("где находится ") && !result.terms.includes(words[1]))
        continue;
      if (quote.startsWith("#") && matches < words.length && !query.includes("называется")) continue;
      if (/₽/.test(quote) && /перед|подготов|натощак|есть|пить|длится|времени|продукт|накануне/.test(query))
        continue;
      const rank =
        result.score *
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
