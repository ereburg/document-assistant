"use client";

import { useCallback, useEffect, useState } from "react";
import type { DocumentDto } from "@/entities/document/model/types";
import { isProcessingStatus } from "@/entities/document/model/status";
import { readApiError } from "@/shared/api/errors";

export function useDocumentsList() {
  const [rows, setRows] = useState<DocumentDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/documents", { cache: "no-store" });
    if (!response.ok) {
      setError(await readApiError(response, "Не удалось загрузить список документов"));
      return;
    }
    const body = (await response.json()) as { documents: DocumentDto[] };
    setRows(body.documents);
    setError(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function tick() {
      try {
        await load();
      } catch {
        if (!cancelled) setError("Нет связи с сервером. Попробуйте ещё раз.");
      }
    }
    void tick();
    const timer = window.setInterval(() => {
      setRows((current) => {
        if (current?.some((row) => isProcessingStatus(row.status))) void tick();
        return current;
      });
    }, 2000);
    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
    };
  }, [load]);

  return { rows, error, reload: load, setError };
}
