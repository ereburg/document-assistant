export function citationMarkdown(text: string) {
  return text.replace(/\[(\d+)\]/g, "[$1](#cite-$1)");
}
