import { listChatProfiles } from "@/server/llm/providers";
import { withApiUser } from "../lib/require-api-user";

export const GET = withApiUser(async (_request, user) => {
  const providers = await listChatProfiles(user.id, user.isDemo);
  return Response.json({
    providers,
    demo: !providers.some((provider) => provider.id.startsWith("assistant-") && provider.configured),
  });
});
