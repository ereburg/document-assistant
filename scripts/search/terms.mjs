import { stemmer } from "@orama/stemmers/russian";
import { tokenize } from "../../packages/core/lexical";
import { pdfMatch } from "../../packages/core/pdf-match";
export function terms(text) {
  return [
    ...new Set(
      tokenize(text)
        .map((w) => stemmer(w.replaceAll("ё", "е")))
        .filter(Boolean),
    ),
  ];
}
export function rows(docs) {
  return docs.flatMap((d) => d.rows.filter((r) => pdfMatch([d.pages[r.page - 1].text], r.quote).length));
}
