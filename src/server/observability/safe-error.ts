import "server-only";

// Driver messages, error names and provider payloads can all contain user input.
const names = new Set([
  "TypeError",
  "SyntaxError",
  "RangeError",
  "TimeoutError",
  "AbortError",
  "QueryError",
  "DrizzleQueryError",
  "ZodError",
  "BodyTooLargeError",
]);
const codes = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOSPC",
  "EACCES",
  "ENOENT",
  "23505",
  "23503",
  "40001",
  "40P01",
  "53300",
  "57014",
]);
export function safeErrorFields(error: unknown) {
  const errorName = error instanceof Error && names.has(error.name) ? error.name : "Error";
  const code = error instanceof Error && "code" in error ? error.code : undefined;
  return typeof code === "string" && codes.has(code) ? { errorName, errorCode: code } : { errorName };
}
