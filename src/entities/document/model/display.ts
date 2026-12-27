import type { DocumentState } from "./contracts";

export function pending({ status }: DocumentState) {
  return status === "queued" || status === "parsing" || status === "embedding";
}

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

const demoTitles = new Map([
  ["Памятка пациента.pdf", "Памятка пациента"],
  ["pamyatka-severnaya.docx", "Что взять на приём"],
  ["podgotovka-k-issledovaniyam.md", "Подготовка к исследованиям"],
  ["pravila-kliniki-severnaya.md", "Правила клиники"],
  ["tarify-kliniki-severnaya.md", "Тарифы клиники"],
  ["tarify-severnaya.pdf", "Прайс-лист клиники"],
]);
export function documentLabel(title: string, demo?: boolean) {
  return demo ? (demoTitles.get(title) ?? title) : title;
}
