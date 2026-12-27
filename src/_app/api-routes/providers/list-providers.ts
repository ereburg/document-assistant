import { questionQuota } from "@/server/rate-limit/question-quota";
import { platformAvailability } from "@/server/rate-limit/pg-rate-limit";
import { listChatProfiles } from "@/server/llm/providers";
import { withApiUser } from "../lib/require-api-user";

export const GET = withApiUser(async (_request, user) => {
  const providers = await listChatProfiles(user.id, user.isDemo);
  return Response.json(
    {
      providers,
      quota: { ...(await questionQuota(user.id)), platform: await platformAvailability() },
      demo: !providers.some((provider) => provider.id.startsWith("assistant-") && provider.configured),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
