import "server-only";

export function humanizeServerError(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : "";
  if (!message || /failed query|drizzle/i.test(message)) return fallback;
  if (/EMBEDDING_|DATABASE_URL|API_KEY|Invalid environment|ECONNREFUSED/i.test(message)) {
    return "Не получилось обработать файл: сервис эмбеддингов недоступен. Попробуйте ещё раз.";
  }
  if (/не нашлось текста|не осталось фрагментов|текстового слоя|скан/i.test(message)) {
    return "В файле нет текстового слоя: это похоже на скан. Загрузите версию с текстом.";
  }
  if (/не похож на PDF/i.test(message)) return "Нужен PDF, DOCX или Markdown.";
  if (/[А-Яа-яЁё]/.test(message)) return message.slice(0, 500);
  return fallback;
}

export function payloadTooLargeMessage() {
  return "Файл больше 10 МБ. Выберите документ до 10 МБ.";
}

export function isPayloadTooLarge(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  return /formdata|failed to parse body|payload too large|request body exceeded|body exceeded|FUNCTION_PAYLOAD_TOO_LARGE/i.test(
    message,
  );
}
