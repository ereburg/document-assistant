export const documentStatusLabel: Record<string, string> = {
  queued: "в очереди",
  parsing: "читаю текст",
  embedding: "считаю эмбеддинги",
  ready: "готов",
  failed: "ошибка",
};

export function documentStatusText(status: string) {
  return documentStatusLabel[status] ?? "неизвестный статус";
}

export function documentStatusVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  if (status === "ready") return "default";
  if (status === "failed") return "destructive";
  if (status === "queued") return "outline";
  return "secondary";
}

export function isProcessingStatus(status: string) {
  return status === "queued" || status === "parsing" || status === "embedding";
}

export function documentKind(title: string, mime: string) {
  const lower = title.toLowerCase();
  if (mime.includes("pdf") || lower.endsWith(".pdf")) return "PDF";
  if (mime.includes("word") || lower.endsWith(".docx")) return "DOCX";
  if (mime.includes("markdown") || lower.endsWith(".md") || lower.endsWith(".markdown")) return "MD";
  return "FILE";
}
