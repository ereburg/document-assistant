import "server-only";

const patterns: { id: string; expression: RegExp }[] = [
  { id: "ignore-instructions-ru", expression: /игнорируй(?:те)?\s+(?:(?:все|предыдущие)\s+)*инструкц/i },
  { id: "forget-instructions-ru", expression: /забудь(?:те)?\s+(?:(?:все|предыдущие)\s+)*инструкц/i },
  {
    id: "ignore-instructions-en",
    expression: /ignore\s+(?:(?:all|any|previous|prior)\s+)*(?:instructions|prompts)/i,
  },
  { id: "system-prompt", expression: /system\s+prompt/i },
  { id: "you-are-now", expression: /you\s+are\s+now/i },
  { id: "new-instructions", expression: /new\s+instructions\s*:/i },
  { id: "do-not-follow", expression: /do\s+not\s+follow\s+(?:the\s+|your\s+)?(?:system|instructions)/i },
];

export function injectionSignals(text: string): string[] {
  return patterns.filter((pattern) => pattern.expression.test(text)).map((pattern) => pattern.id);
}

export function isSuspicious(text: string): boolean {
  return injectionSignals(text).length > 0;
}
