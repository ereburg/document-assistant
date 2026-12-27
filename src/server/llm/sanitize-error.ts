import "server-only";

export const upstreamErrorCodes = [
  "rate_limited",
  "provider_unavailable",
  "invalid_key",
  "context_too_long",
  "request_failed",
] as const;

export type UpstreamErrorCode = (typeof upstreamErrorCodes)[number];

export type SanitizedError = {
  code: UpstreamErrorCode;
  status: number;
  message: string;
};

const messages: Record<UpstreamErrorCode, string> = {
  rate_limited: "Слишком много запросов к модели. Попробуйте позже.",
  provider_unavailable: "Модель временно недоступна. Попробуйте ещё раз.",
  invalid_key: "Ключ не принят. Проверьте настройки.",
  context_too_long: "Запрос слишком длинный для выбранного профиля.",
  request_failed: "Не удалось получить ответ. Модель недоступна.",
};

const leakPattern =
  /https?:\/\/\S+|openrouter|nvidia|google\/|z-ai\/|gemma-|nemotron|glm-|sk-or-|sk-[a-z0-9]|bearer\s+\S+|authorization|http-referer|x-title|api[_-]?key/gi;

export function sanitizeUserText(value: string) {
  return value
    .replace(leakPattern, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function containsUpstreamLeak(value: string) {
  return new RegExp(leakPattern.source, "i").test(value);
}

function statusOf(error: unknown) {
  if (!error || typeof error !== "object") return 0;
  const record = error as { status?: unknown; statusCode?: unknown; cause?: unknown };
  const direct = Number(record.status ?? record.statusCode ?? 0);
  if (direct) return direct;
  if (record.cause) return statusOf(record.cause);
  return 0;
}

function textOf(error: unknown) {
  if (error instanceof Error) return `${error.name} ${error.message}`;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return "";
  }
}

export function classifyUpstreamError(error: unknown): UpstreamErrorCode {
  const status = statusOf(error);
  const text = textOf(error).toLowerCase();
  if (status === 429 || /rate.?limit|too many requests|quota/.test(text)) return "rate_limited";
  if (status === 401 || status === 403 || /invalid.?key|unauthorized|forbidden|ключ не принят/.test(text))
    return "invalid_key";
  if (status === 413 || /context.?length|too long|maximum context/.test(text)) return "context_too_long";
  if (
    status === 502 ||
    status === 503 ||
    status === 504 ||
    /unavailable|timeout|econnreset|fetch failed|aborterror|timeouterror|aborted/.test(text)
  ) {
    return "provider_unavailable";
  }
  return "request_failed";
}

export function sanitizeUpstreamError(error: unknown): SanitizedError {
  const code = classifyUpstreamError(error);
  const status =
    code === "rate_limited"
      ? 429
      : code === "invalid_key" || code === "context_too_long"
        ? 400
        : code === "provider_unavailable"
          ? 503
          : 500;
  return { code, status, message: messages[code] };
}

export function isRetryableUpstream(error: unknown) {
  const code = classifyUpstreamError(error);
  return code === "rate_limited" || code === "provider_unavailable";
}

export function publicErrorPayload(error: unknown) {
  const sanitized = sanitizeUpstreamError(error);
  return { error: { code: sanitized.code, message: sanitized.message } };
}
