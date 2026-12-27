import "server-only";

const PAGE_MARKER = /^(?:страница|page)\s+\d+(?:\s*(?:из|of)\s*\d+)?$/i;
const ONLY_NUMBER = /^\d{1,4}$/;

export function cleanText(raw: string): string {
  const normalized = raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\u00a0/g, " ");
  const lines = normalized.split("\n").map((line) => line.replace(/[ \t]+/g, " ").trimEnd());
  const kept = lines.filter((line) => {
    const trimmed = line.trim();
    if (!trimmed) return true;
    if (ONLY_NUMBER.test(trimmed)) return false;
    if (PAGE_MARKER.test(trimmed)) return false;
    return true;
  });
  return kept
    .join("\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
