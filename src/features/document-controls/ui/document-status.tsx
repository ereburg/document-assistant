import { Badge } from "@/shared/ui/states";
import { Alert } from "@/shared/ui/feedback";
import { RotateIcon } from "@/shared/ui/icons";
import { useState } from "react";
import { CheckCircle, Clock, TriangleAlert } from "lucide-react";
import { documentLabels, type DocumentState } from "@/entities/document";
import { percent } from "@/shared/lib/percent";
import { Button } from "@/shared/ui/button";
import { Spinner } from "@/shared/ui/spinner";
import { Progress } from "@/shared/ui/progress";

export function DocumentStatus({
  row,
}: {
  row: DocumentState & { pageCount?: number | null; originalPdf?: boolean; mime?: string };
}) {
  const { status, title } = row;
  const Icon =
    status === "failed"
      ? TriangleAlert
      : status === "ready"
        ? CheckCircle
        : status === "queued"
          ? Clock
          : Spinner;
  return (
    <Badge
      tone={
        status === "failed"
          ? "danger"
          : status === "ready"
            ? "success"
            : status === "queued"
              ? "neutral"
              : "info"
      }
      role="status"
      aria-atomic="true"
      data-status={status}
      className="doc-status"
    >
      <Icon aria-hidden="true" className="size-4" />
      <span className="sr-only">{title} · </span>
      <span>
        {status === "parsing" && row.pageCount && (row.originalPdf || row.mime === "application/pdf")
          ? "Распознавание"
          : documentLabels[status]}
      </span>
    </Badge>
  );
}

export function DocumentProgress({
  row,
  refresh,
}: {
  row: DocumentState & { demo?: boolean };
  refresh: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function retry() {
    setBusy(true);
    setError("");
    try {
      const result = await fetch("/api/documents/" + row.id + "/retry", { method: "POST" });
      if (!result.ok) {
        const body = await result.json();
        setError(
          body.error?.message ||
            (typeof body.error === "string" ? body.error : null) ||
            "Не удалось повторить обработку",
        );
      }
      refresh();
    } catch {
      setError("Нет связи с сервером. Повторите попытку.");
    } finally {
      setBusy(false);
    }
  }
  if (row.status === "failed")
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <p className="text-sm text-destructive wrap-anywhere">{row.error || "Не удалось обработать файл"}</p>
        {!row.demo && (
          <Button variant="outline" size="sm" disabled={busy} onClick={retry}>
            <RotateIcon />
            Повторить обработку
          </Button>
        )}
        {error && (
          <Alert tone="error" className="w-full">
            {error}
          </Alert>
        )}
      </div>
    );
  if (row.status !== "embedding") return null;
  if (!row.totalChunks) return <Progress value={null} aria-label={`Индексация файла ${row.title}`} />;
  const value = Math.floor(percent(row.processedChunks, row.totalChunks));
  const text = `Фрагментов обработано — ${row.processedChunks} из ${row.totalChunks}`;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
        <span>{text}</span>
        <span className="tabular-nums">{value}%</span>
      </div>
      <Progress aria-label={`Индексация файла ${row.title}`} aria-valuetext={text} value={value} />
    </div>
  );
}
