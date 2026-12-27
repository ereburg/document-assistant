"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { documentKeys } from "@/entities/document";
import { toast } from "@/shared/ui/toast";
import { uploadDocument } from "../api/upload-document";
import {
  beginUpload,
  finishUpload,
  getUploadSession,
  markUploadAwaitingDocuments,
  setUploadProgress,
  useUploadSession,
} from "./upload-session";

export function useUploadDocument() {
  const queryClient = useQueryClient();
  const session = useUploadSession();
  const mutation = useMutation({
    mutationFn: ({ file, onProgress }: { file: File; onProgress?: (ratio: number) => void }) =>
      uploadDocument(file, onProgress),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: documentKeys.all });
      await queryClient.invalidateQueries({ queryKey: ["context", "/api/documents"] });
    },
  });

  async function uploadFile(
    file: File,
    options?: { onProgress?: (ratio: number) => void; awaitDocuments?: boolean },
  ) {
    if (getUploadSession().active) return null;
    beginUpload(file.name);
    try {
      const result = await mutation.mutateAsync({
        file,
        onProgress: (ratio) => {
          setUploadProgress(ratio);
          options?.onProgress?.(ratio);
        },
      });
      if (options?.awaitDocuments) markUploadAwaitingDocuments();
      else finishUpload();
      toast.add({
        type: "success",
        title: `Файл «${file.name}» загружен`,
        description: "Отправлен на индексацию",
      });
      return result;
    } catch (error) {
      finishUpload();
      toast.add({
        type: "error",
        title: error instanceof Error ? error.message : "Не удалось загрузить файл",
      });
      throw error;
    }
  }

  return { ...mutation, session, busy: session.active, uploadFile };
}
