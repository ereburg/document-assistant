"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { documentKeys } from "@/entities/document";
import { usageKeys } from "@/entities/usage";
import { deleteDocument, retryDocument } from "../api/delete-document";

export function useDeleteDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteDocument,
    onSuccess: async (_result, id) => {
      queryClient.removeQueries({ queryKey: documentKeys.detail(id) });
      await queryClient.invalidateQueries({ queryKey: documentKeys.all });
    },
  });
}

export function useRetryDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: retryDocument,
    onSuccess: async (_result, id) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: documentKeys.all }),
        queryClient.invalidateQueries({ queryKey: documentKeys.detail(id) }),
        queryClient.invalidateQueries({ queryKey: usageKeys.all }),
      ]);
    },
  });
}
