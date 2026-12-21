import "server-only";

import type { UIMessage } from "ai";

const maxMessages = 32;
const maxHistoryChars = 24_000;
const maxQuestionChars = 4_000;

export function chatTooLarge(messages: UIMessage[]) {
  if (messages.length > maxMessages) return "История слишком длинная. Начните новый чат.";
  let chars = 0;
  for (const message of messages) {
    for (const part of message.parts ?? []) {
      if (part.type === "text") chars += part.text.length;
    }
  }
  if (chars > maxHistoryChars) return "История слишком длинная. Начните новый чат.";
  return null;
}

export function questionTooLong(question: string) {
  return question.length > maxQuestionChars ? "Вопрос слишком длинный." : null;
}
