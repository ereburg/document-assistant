"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { documentKeys } from "@/entities/document";
import { useWorkspaceOwner } from "@/entities/session";
import { toast } from "@/shared/ui/toast";
import { uploadDocument } from "../api/upload-document";
import { retryUpload, selectUploads, uploadBatch, type UploadRow } from "./upload-batch";
import {
  beginUpload,
  finishUpload,
  getUploadSession,
  setUploadProgress,
  useUploadSession,
} from "./upload-session";

export function useUploadDocument(
  options: { maxBytes?: number; onComplete?: () => void; onAccepted?: () => void } = {},
) {
  const queryClient = useQueryClient();
  const session = useUploadSession();
  const owner = useWorkspaceOwner();
  const [batch, setBatch] = useState<{ owner?: string; rows: UploadRow[] }>();
  const rows = batch?.owner === owner ? (batch?.rows ?? []) : [];
  const active = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      active.current?.abort();
    },
    [owner],
  );

  async function start(input: UploadRow[]) {
    if (!input.length || getUploadSession().active || active.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    const pending = input.find((row) => row.state === "waiting");
    try {
      // An offline mutation must not be replayed automatically after reconnecting.
      const result = await uploadBatch(
        input,
        async (file, operation) => {
          beginUpload(file.name);
          await uploadDocument(file, setUploadProgress, { operation, owner, signal });
        },
        (next) => setBatch({ owner, rows: next }),
        signal,
      );
      if (!result || signal.aborted) return;
      const accepted = result.filter((row) => row.state === "accepted");
      const failures = result.filter((row) => row.state === "failed");
      if (pending) void queryClient.invalidateQueries({ queryKey: documentKeys.list, exact: true });
      if (accepted.length) options.onAccepted?.();
      if (failures.length) {
        setBatch({ owner, rows: result });
        toast.add({
          type: "error",
          title:
            result.length === 1
              ? failures[0].message
              : "Принято файлов " + accepted.length + " из " + result.length,
        });
        return;
      }
      setBatch(undefined);
      toast.add({
        type: "success",
        title: result.length === 1 ? "Файл загружен" : "Файлы загружены",
        description:
          result.length === 1
            ? "«" + result[0].name + "» отправлен на индексацию"
            : "Принято файлов " + result.length,
      });
      options.onComplete?.();
    } catch (error) {
      if (!signal.aborted)
        toast.add({
          type: "error",
          title: error instanceof Error ? error.message : "Не удалось загрузить файл",
        });
    } finally {
      active.current = null;
      if (pending) finishUpload();
    }
  }
  return {
    busy: session.active,
    rows,
    uploadFiles: (files: File[]) => start(selectUploads(files, options.maxBytes)),
    retry: (operation: string) => start(retryUpload(rows, operation)),
    dismiss: () => setBatch(undefined),
  };
}
