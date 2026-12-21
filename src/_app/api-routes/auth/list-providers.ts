import { enabledAuthProviders } from "@/server/auth/providers";
import { withRequest } from "@/server/observability/request-context";

export async function GET(request: Request) {
  return withRequest(request, async () => Response.json(enabledAuthProviders()));
}
