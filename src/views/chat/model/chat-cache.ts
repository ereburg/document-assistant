import type { ChatUIMessage } from "@/entities/chat-message/model/types";

const cache = new Map<string, ChatUIMessage[]>();

export function rememberChat(id: string, messages: ChatUIMessage[]) {
  cache.set(id, messages);
}

export function recallChat(id: string) {
  return cache.get(id);
}
