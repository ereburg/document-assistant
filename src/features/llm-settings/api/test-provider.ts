import type { ByokProviderId } from "@/entities/llm-provider/model/types";
import { readApiError } from "@/shared/api/errors";

export type ProbeResponse = { ok: boolean; message: string };

export async function testProvider(
  provider: ByokProviderId | "demo" | "ollama",
  payload: { apiKey?: string; defaultModel?: string; extraConfig?: Record<string, string> } = {},
): Promise<ProbeResponse> {
  const response = await fetch("/api/providers/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider, ...payload }),
  });
  if (!response.ok) throw new Error(await readApiError(response, "Не удалось проверить подключение"));
  return (await response.json()) as ProbeResponse;
}

export async function fetchByokSettings() {
  const response = await fetch("/api/settings/providers", { cache: "no-store" });
  if (!response.ok) throw new Error(await readApiError(response, "Не удалось загрузить настройки"));
  return (await response.json()) as {
    providers: Array<{
      providerId: ByokProviderId;
      isConfigured: boolean;
      keyHint: string | null;
      defaultModel: string | null;
    }>;
  };
}

export async function saveByokSettings(payload: {
  providerId: ByokProviderId;
  apiKey: string;
  defaultModel?: string;
  extraConfig?: { folderId?: string };
}) {
  const response = await fetch("/api/settings/providers", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(await readApiError(response, "Не удалось сохранить ключ"));
  return response.json();
}

export async function deleteByokSettings(providerId: ByokProviderId) {
  const response = await fetch(`/api/settings/providers?providerId=${encodeURIComponent(providerId)}`, {
    method: "DELETE",
  });
  if (!response.ok) throw new Error(await readApiError(response, "Не удалось удалить ключ"));
}
