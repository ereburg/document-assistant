"use client";

import { useQuery } from "@tanstack/react-query";
import type { DocumentDetailDto, DocumentDto } from "@/entities/document/model/types";
import { isProcessingStatus } from "@/entities/document/model/status";
import { readApiError } from "@/shared/api/errors";

export const documentKeys = {
  all: ["documents"] as const,
  list: () => [...documentKeys.all, "list"] as const,
  detail: (id: string) => [...documentKeys.all, "detail", id] as const,
};

export async function fetchDocuments() {
  const response = await fetch("/api/documents");
  if (!response.ok) throw new Error(await readApiError(response, "Не удалось загрузить список документов"));
  const body = (await response.json()) as { documents: DocumentDto[] };
  return body.documents;
}

export async function fetchDocument(id: string) {
  const response = await fetch(`/api/documents/${id}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(await readApiError(response, "Не удалось открыть документ"));
  return (await response.json()) as DocumentDetailDto;
}

export function useDocumentsQuery() {
  return useQuery({
    queryKey: documentKeys.list(),
    queryFn: fetchDocuments,
    refetchInterval: (query) =>
      query.state.data?.some((row) => isProcessingStatus(row.status)) ? 2000 : false,
  });
}

export function useDocumentQuery(id: string) {
  return useQuery({
    queryKey: documentKeys.detail(id),
    queryFn: () => fetchDocument(id),
    refetchInterval: (query) =>
      query.state.data && isProcessingStatus(query.state.data.document.status) ? 2000 : false,
  });
}
