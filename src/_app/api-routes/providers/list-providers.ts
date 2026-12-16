import { providerHint } from "@/entities/llm-provider/model/settings";
import { listProviders } from "@/server/llm/providers";
import { ensureDatabase } from "@/server/db/bootstrap";
import { withRequest } from "@/server/observability/request-context";

export async function GET(request: Request) {
  return withRequest(request, async () => {
    await ensureDatabase();
    const providers = listProviders().map((provider) => ({
      id: provider.id,
      label: provider.label,
      configured: provider.configured,
      supportsTools: provider.supportsTools,
      supportsUsage: provider.supportsUsage,
      demo: provider.id === "demo",
      hint: provider.configured ? undefined : providerHint(provider.id),
    }));
    return Response.json({ providers, demo: !providers.some((provider) => provider.id !== "demo" && provider.configured) });
  });
}
