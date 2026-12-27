import { getSessionUser, type SessionUser } from "@/server/auth/require-session";
import { withRequest } from "@/server/observability/request-context";
import { jsonError } from "./json-error";

export async function requireApiUser(
  request: Request,
): Promise<{ user: SessionUser; response?: undefined } | { user?: undefined; response: Response }> {
  const user = await getSessionUser(request);
  if (!user) return { response: jsonError(401, "unauthorized", "Нужно войти в аккаунт.") };
  return { user };
}

type RouteContext = { params: Promise<Record<string, string>> };

export function withApiUser<C = RouteContext>(
  handler: (request: Request, user: SessionUser, context: C) => Promise<Response>,
) {
  return async (request: Request, context?: C) =>
    withRequest(request, async () => {
      const auth = await requireApiUser(request);
      if (auth.response) return auth.response;
      return handler(request, auth.user, context as C);
    });
}
