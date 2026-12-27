import type { UIMessage } from "ai";

const maxMessages = 32;
const maxHistoryChars = 24_000;
export const maxQuestionChars = 4_000;

function historyChars(messages: UIMessage[]) {
  let chars = 0;
  for (const message of messages) {
    for (const part of message.parts ?? []) {
      if (part.type === "text") chars += part.text.length;
    }
  }
  return chars;
}

// The API validates the history after appending the new user turn.
export function remainingQuestionChars(messages: UIMessage[]) {
  return messages.length >= maxMessages ? 0 : Math.max(0, maxHistoryChars - historyChars(messages));
}

export function chatTooLarge(messages: UIMessage[]) {
  if (messages.length > maxMessages || historyChars(messages) > maxHistoryChars)
    return "История слишком длинная. Начните новый чат.";
  return null;
}

export function questionTooLong(question: string) {
  return question.length > maxQuestionChars ? "Вопрос слишком длинный." : null;
}
