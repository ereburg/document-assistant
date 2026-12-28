export class PdfIssue extends Error {}
export const maxBytes = 15 * 1024 * 1024;
export const maxPages = 10;
export const openLimit = 30000;
export const pageLimit = 90000;

export function checkSize(bytes: number) {
  if (!bytes) throw new PdfIssue("Файл пуст. Выберите другой PDF.");
  if (bytes > maxBytes) throw new PdfIssue("PDF превышает 15 МБ.");
}

export function rasterScale(width: number, height: number) {
  if (!(width > 0 && height > 0 && Number.isFinite(width + height)))
    throw new PdfIssue("Некорректный размер страницы.");
  return Math.min(2100 / Math.max(width, height), 4);
}

// Tesseract termination does not settle a pending recognize() promise.
export function bounded<T>(work: Promise<T>, signal: AbortSignal, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const abort = () => finish(() => reject(signal.reason));
    const timer = setTimeout(
      () => finish(() => reject(new PdfIssue(label + " · время ожидания истекло."))),
      ms,
    );
    function finish(settle: () => void) {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      settle();
    }
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    work.then(
      (value) => finish(() => resolve(value)),
      (error) => finish(() => reject(error)),
    );
  });
}

export async function pageQueue<T>(
  count: number,
  signal: AbortSignal,
  read: (n: number) => Promise<T>,
  limit = pageLimit,
) {
  if (count > maxPages) throw new PdfIssue("Доступно до 10 страниц в одном PDF.");
  const result: T[] = [];
  for (let n = 1; n <= count; n++) {
    signal.throwIfAborted();
    result.push(await bounded(read(n), signal, limit, "Страница " + n));
  }
  return result;
}
