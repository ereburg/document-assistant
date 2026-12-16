export type ApiErrorBody = {
  error?: { code?: string; message?: string } | string;
};

export function humanizeMessage(message: string, fallback = "Не получилось выполнить запрос. Попробуйте ещё раз.") {
  const text = message.trim();
  if (!text) return fallback;
  if (/an error occurred/i.test(text)) return "Не удалось получить ответ. Модель недоступна.";
  if (/EMBEDDING_|DATABASE_URL|API_KEY|Invalid environment|ECONNREFUSED/i.test(text)) {
    return "Сервис временно недоступен. Попробуйте ещё раз.";
  }
  if (/failed to parse body|formdata|payload too large|request body exceeded/i.test(text)) {
    return "Файл больше 10 МБ. Выберите документ до 10 МБ.";
  }
  if (/[A-Za-z]/.test(text) && !/[А-Яа-яЁё]/.test(text)) return fallback;
  return text;
}

export async function readApiError(response: Response, fallback: string) {
  const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
  const raw = typeof body?.error === "string" ? body.error : body?.error?.message;
  return humanizeMessage(raw ?? "", fallback);
}
