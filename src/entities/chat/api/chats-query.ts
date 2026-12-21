"use client";

import { useQuery } from "@tanstack/react-query";
import type { ChatSummaryDto } from "@/entities/chat/model/types";
import { readApiError } from "@/shared/api/errors";

export const chatKeys = {
  all: ["chats"] as const,
  list: () => [...chatKeys.all, "list"] as const,
  detail: (id: string) => [...chatKeys.all, "detail", id] as const,
};

export async function fetchChats() {
  const response = await fetch("/api/chats");
  if (!response.ok) throw new Error(await readApiError(response, "Не удалось загрузить чаты"));
  const body = (await response.json()) as { chats: ChatSummaryDto[] };
  return body.chats;
}

export async function fetchChat(id: string) {
  const response = await fetch(`/api/chats/${encodeURIComponent(id)}`);
  if (response.status === 404) return { messages: [] as unknown[] };
  if (!response.ok) throw new Error(await readApiError(response, "Не удалось открыть чат"));
  return (await response.json()) as { messages: unknown[] };
}

export function useChatsQuery() {
  return useQuery({
    queryKey: chatKeys.list(),
    queryFn: fetchChats,
  });
}
