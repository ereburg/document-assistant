import { ensureDatabase } from "@/server/db/bootstrap";
import { getAuth } from "@/server/auth/auth";
import { demoUserEmail, demoUserPassword, ensureDemoUser } from "@/server/auth/demo-user";
import { logger } from "@/server/observability/logger";
import { safeErrorFields } from "@/server/observability/safe-error";
import { withRequest } from "@/server/observability/request-context";
import { jsonError } from "../lib/json-error";

function copyCookies(from: Response, to: Response) {
  const cookies = typeof from.headers.getSetCookie === "function" ? from.headers.getSetCookie() : [];
  for (const cookie of cookies) to.headers.append("set-cookie", cookie);
  return to;
}

export async function POST(request: Request) {
  return withRequest(request, async () => {
    try {
      await ensureDatabase();
      await ensureDemoUser();
      const response = await (await getAuth()).api.signInEmail({
        body: {
          email: demoUserEmail(),
          password: await demoUserPassword(),
        },
        headers: request.headers,
        asResponse: true,
      });
      if (!response.ok) {
        logger.error({ status: response.status }, "demo login failed");
        return jsonError(503, "demo_unavailable", "Демо-вход сейчас недоступен. Попробуйте ещё раз.");
      }
      const payload = (await response.json().catch(() => null)) as { user?: { name?: string; email?: string } } | null;
      const result = Response.json({
        ok: true,
        user: {
          name: payload?.user?.name ?? "Демо-аккаунт",
          email: payload?.user?.email ?? demoUserEmail(),
          isDemo: true,
        },
      });
      return copyCookies(response, result);
    } catch (error) {
      logger.error(safeErrorFields(error), "demo login failed");
      return jsonError(503, "demo_unavailable", "Демо-вход сейчас недоступен. Попробуйте ещё раз.");
    }
  });
}
