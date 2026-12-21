import { getSessionUser, type SessionUser } from "@/server/auth/require-session";
import { jsonError } from "./json-error";

export async function requireApiUser(request: Request): Promise<{ user: SessionUser; response?: undefined } | { user?: undefined; response: Response }> {
  const user = await getSessionUser(request);
  if (!user) return { response: jsonError(401, "unauthorized", "Нужно войти в аккаунт.") };
  return { user };
}
