// The index joins paragraphs, whereas PDF.js returns positioned glyph runs.
// Keep UTF-16 offsets so that ligatures and split words retain their geometry.
function normalize(text: string, offsets?: number[]) {
  let result = "";
  let index = 0;
  for (const point of text) {
    const value = point
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\s\u00ad\u200b]/gu, "");
    if (offsets) for (let i = 0; i < value.length; i++) offsets.push(index);
    result += value;
    index += point.length;
  }
  return result;
}

export function pdfMatch(runs: string[], context: string, start = 0, end = context.length) {
  const offsets: number[] = [];
  const text = normalize(runs.join(""), offsets);
  const fragment = normalize(context);
  const phrase = normalize(context.slice(start, end));
  if (!phrase) return [];
  let at = text.indexOf(fragment);
  if (at >= 0) {
    if (text.indexOf(fragment, at + 1) >= 0) return [];
    at += normalize(context.slice(0, start)).length;
  } else {
    // When extraction differs, only trust a unique, substantial quotation.
    at = text.indexOf(phrase);
    if (phrase.length < 8 || at < 0 || text.indexOf(phrase, at + 1) >= 0) return [];
  }
  if (!text.startsWith(phrase, at)) return [];
  const left = offsets[at];
  const right = offsets[at + phrase.length] ?? runs.join("").length;
  const ranges = [];
  let base = 0;
  for (const [index, run] of runs.entries()) {
    const from = Math.max(0, left - base);
    const to = Math.min(run.length, right - base);
    if (to > from && run.slice(from, to).trim()) ranges.push({ index, from, to });
    base += run.length;
    if (base >= right) break;
  }
  return ranges;
}
