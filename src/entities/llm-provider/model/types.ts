export type ProviderId = string;

export type ProviderOption = {
  id: ProviderId;
  label: string;
  configured: boolean;
  supportsTools: boolean;
  supportsUsage: boolean;
  isFree?: boolean;
  demo?: boolean;
  hint?: string;
};

export type ByokProviderId = "openai" | "openrouter" | "yandex" | "gigachat";

export type ByokPublicSettings = {
  providerId: ByokProviderId;
  isConfigured: boolean;
  keyHint: string | null;
  defaultModel: string | null;
};
