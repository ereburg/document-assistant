import { providersResponse } from "@/lib/contracts";
import { listProviders } from "@/lib/llm/providers";

export const dynamic = "force-dynamic";

export function GET() {
  const providers = listProviders().map((provider) => ({
    id: provider.id,
    label: provider.label,
    configured: provider.configured,
    supportsTools: provider.supportsTools,
    supportsUsage: provider.supportsUsage,
  }));
  return Response.json(providersResponse.parse({ providers }));
}
