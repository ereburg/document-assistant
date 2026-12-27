export type ApiErrorBody = {
  error?: { code?: string; message?: string } | string;
};

export function humanizeMessage(
  message: string,
  fallback = "Не получилось выполнить запрос. Попробуйте ещё раз.",
) {
  const text = message.trim();
  if (!text) return fallback;
  if (/an error occurred/i.test(text)) return "Не удалось получить ответ. Модель недоступна.";
  if (/EMBEDDING_|DATABASE_URL|API_KEY|Invalid environment|ECONNREFUSED/i.test(text)) {
    return "Сервис временно недоступен. Попробуйте ещё раз.";
  }
  if (
    /failed to parse body|formdata|payload too large|request body exceeded|FUNCTION_PAYLOAD_TOO_LARGE|Request Entity Too Large/i.test(
      text,
    )
  ) {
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

export function uploadFailureMessage(
  status: number,
  rawBody: string,
  fallback = "Не удалось загрузить файл",
) {
  if (status === 413) return "Файл больше 10 МБ. Выберите документ до 10 МБ.";
  const body = parseErrorBody(rawBody);
  const raw = typeof body?.error === "string" ? body.error : body?.error?.message;
  if (raw) return humanizeMessage(raw, fallback);
  if (status === 415) return "Нужен PDF, DOCX или Markdown до 10 МБ";
  if (status === 429) return "Слишком много запросов. Попробуйте позже.";
  if (status === 403) return "Демо-корпус только для чтения.";
  if (status >= 500) return "Сервис временно недоступен. Попробуйте ещё раз.";
  return humanizeMessage(rawBody, fallback);
}

function parseErrorBody(raw: string): ApiErrorBody | null {
  try {
    return JSON.parse(raw) as ApiErrorBody;
  } catch {
    return null;
  }
}
