import type { LlmSettings, ServerProviderId } from "@/entities/llm-provider/model/settings";
import { readApiError } from "@/shared/api/errors";

export type ProbeResponse = { ok: boolean; message: string; models?: string[] };

export async function testProvider(provider: ServerProviderId, settings: LlmSettings): Promise<ProbeResponse> {
  const response = await fetch("/api/providers/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider, settings }),
  });
  if (!response.ok) throw new Error(await readApiError(response, "Не удалось проверить подключение"));
  return (await response.json()) as ProbeResponse;
}
