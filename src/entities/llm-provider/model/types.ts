export type ProviderId = "demo" | "yandex" | "gigachat" | "openai-compatible" | "ollama";

export type ProviderOption = {
  id: ProviderId | "auto";
  label: string;
  configured: boolean;
  supportsTools: boolean;
  supportsUsage: boolean;
  demo?: boolean;
  hint?: string;
};
