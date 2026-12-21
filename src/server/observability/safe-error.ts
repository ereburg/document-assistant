import "server-only";

const databaseUrl = /\b(?:postgres|postgresql|mysql|mongodb|redis):\/\/\S+/gi;
const userinfoUrl = /\b[a-z][a-z0-9+.-]*:\/\/[^\s/]*:[^\s@/]+@\S+/gi;
const labeledSecret = /\b(api[_-]?key|authorization|bearer|password|secret|token)\b\s*[:=]\s*\S+/gi;

export function safeErrorFields(error: unknown) {
  const errorName = error instanceof Error && error.name ? error.name : "Error";
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const firstLine = raw.split(/\r?\n/, 1)[0] ?? "";
  const errorMessage = firstLine
    .replace(databaseUrl, (match) => `${match.slice(0, match.indexOf("://") + 3)}***`)
    .replace(userinfoUrl, (match) => `${match.slice(0, match.indexOf("://") + 3)}***`)
    .replace(labeledSecret, "$1=***")
    .slice(0, 200);
  return { errorName, errorMessage };
}
