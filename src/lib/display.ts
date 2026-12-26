import type { DocumentState } from "./contracts";

export function pending({ status }: DocumentState) {
  return status === "queued" || status === "parsing" || status === "embedding";
}

export function percent(part: number, total: number) {
  return total > 0 ? Math.min(100, Math.max(0, (part / total) * 100)) : 0;
}

const rubles = new Intl.NumberFormat("ru-RU", {
  style: "currency",
  currency: "RUB",
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
export const money = (value: number) => rubles.format(value);

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} КБ`;
  return `${(bytes / (1024 * 1024)).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} МБ`;
}

export function fileInfo(mime?: string, pages?: number | null) {
  if (mime === "application/pdf") return pages ? `PDF · ${pages} стр.` : "PDF";
  if (mime === "text/markdown") return "Markdown";
  return mime ? "DOCX" : "";
}
