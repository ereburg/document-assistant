import "server-only";

export type UsageKind = "chat" | "embed" | "tool";

export type TokenRates = {
  inputPer1k: number;
  outputPer1k: number;
};

// Illustrative ledger rates in RUB per 1 000 tokens. Not a provider invoice.
const chatRates: Record<string, TokenRates> = {
  yandex: { inputPer1k: 0.4, outputPer1k: 1.2 },
  gigachat: { inputPer1k: 0.2, outputPer1k: 0.6 },
  "openai-compatible": { inputPer1k: 0.15, outputPer1k: 0.6 },
  "local-qwen": { inputPer1k: 0, outputPer1k: 0 },
  ollama: { inputPer1k: 0, outputPer1k: 0 },
  "assistant-default": { inputPer1k: 0, outputPer1k: 0 },
  "assistant-fast": { inputPer1k: 0, outputPer1k: 0 },
  "assistant-deep": { inputPer1k: 0, outputPer1k: 0 },
  "byok:openai": { inputPer1k: 0.15, outputPer1k: 0.6 },
  "byok:openrouter": { inputPer1k: 0.15, outputPer1k: 0.6 },
  "byok:yandex": { inputPer1k: 0.4, outputPer1k: 1.2 },
  "byok:gigachat": { inputPer1k: 0.2, outputPer1k: 0.6 },
  // Illustrative rate so the demo ledger is visible. Not an invoice.
  demo: { inputPer1k: 0.05, outputPer1k: 0.2 },
};

const embedRates: Record<string, TokenRates> = {
  "openai-compatible": { inputPer1k: 0.01, outputPer1k: 0 },
  "platform-embed": { inputPer1k: 0, outputPer1k: 0 },
  fts: { inputPer1k: 0, outputPer1k: 0 },
  local: { inputPer1k: 0, outputPer1k: 0 },
};

export function ratesFor(kind: UsageKind, provider: string): TokenRates {
  if (kind === "embed") return embedRates[provider] ?? { inputPer1k: 0.01, outputPer1k: 0 };
  if (kind === "tool") return { inputPer1k: 0, outputPer1k: 0 };
  return chatRates[provider] ?? { inputPer1k: 0.2, outputPer1k: 0.6 };
}

export function costRub(input: {
  kind: UsageKind;
  provider: string;
  inputTokens: number;
  outputTokens: number;
}): number {
  const rates = ratesFor(input.kind, input.provider);
  const cost =
    (input.inputTokens / 1000) * rates.inputPer1k + (input.outputTokens / 1000) * rates.outputPer1k;
  return Math.round(cost * 10000) / 10000;
}
