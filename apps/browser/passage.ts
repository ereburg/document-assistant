import { withReportHeadings } from "@context/core/lexical";
import type { Sheet } from "./model";

export function fragments(text: string) {
  return text
    .split(/\n+|(?<=[.!?])(?!(?<=руб\.)[ \t]+\d)\s+/iu)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function pageFragments(sheet: Sheet) {
  // Older indexes split a price such as "руб. 500" after the abbreviation.
  const parts = sheet.chunks && !/руб\.[ \t]+\d/i.test(sheet.text) ? sheet.chunks : fragments(sheet.text);
  return withReportHeadings(parts, sheet.text);
}

export function neighbors(sheet: Sheet, quote: string) {
  const parts = pageFragments(sheet);
  const index = parts.indexOf(quote);
  if (index < 0 || parts.lastIndexOf(quote) !== index) return;
  const before = index > 0 ? parts[index - 1].replace(/^#{1,6}\s+/, "") : undefined;
  const after = parts.at(index + 1)?.replace(/^#{1,6}\s+/, "");
  if (!before && !after) return;
  return {
    before: before && before.length > 200 ? "…" + before.slice(-200).replace(/^\S*\s/, "") : before,
    after: after && after.length > 200 ? after.slice(0, 200).replace(/\s\S*$/, "") + "…" : after,
  };
}
