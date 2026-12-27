import { demoReadiness } from "@/server/ingest/demo-readiness";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getAuth } from "@/server/auth/auth";
import { cleanupExpiredDemoUsersIfDue, createTemporaryDemoUser } from "@/server/auth/demo-user";
import { runDemoCredentialSignIn } from "@/server/auth/demo-sign-in-gate";
import { logger } from "@/server/observability/logger";
import { safeErrorFields } from "@/server/observability/safe-error";
import { withRequest } from "@/server/observability/request-context";
import { addressRateSubject, takeRateLimit } from "@/server/rate-limit/pg-rate-limit";
import { jsonError, rateLimitedError } from "../lib/json-error";

function forwardSetCookies(from: Response, to: Response) {
  const cookies = typeof from.headers.getSetCookie === "function" ? from.headers.getSetCookie() : [];
  for (const cookie of cookies) to.headers.append("set-cookie", cookie);
  return to;
}

export async function POST(request: Request) {
  return withRequest(request, async () => {
    try {
      await ensureDatabase();
      const limited = await takeRateLimit(addressRateSubject(request.headers), "auth_demo");
      if (!limited.ok) return rateLimitedError(limited.retryAfterSeconds, limited.message);
      if ((await demoReadiness()).status === "incomplete")
        return jsonError(503, "demo_unavailable", "Демонстрационные документы пока недоступны.");
      await cleanupExpiredDemoUsersIfDue();
      const demo = await createTemporaryDemoUser();
      const signedIn = await runDemoCredentialSignIn(async () =>
        (await getAuth()).api.signInEmail({
          body: {
            email: demo.email,
            password: demo.password,
          },
          headers: request.headers,
          asResponse: true,
        }),
      );
      if (!signedIn.ok) {
        logger.error({ status: signedIn.status }, "demo login failed");
        return jsonError(503, "demo_unavailable", "Демо-вход сейчас недоступен. Попробуйте ещё раз.");
      }
      const payload = (await signedIn.json().catch(() => null)) as {
        user?: { name?: string; email?: string };
      } | null;
      const result = Response.json({
        ok: true,
        user: {
          name: payload?.user?.name ?? "Демо-аккаунт",
          email: payload?.user?.email ?? demo.email,
          isDemo: true,
        },
      });
      return forwardSetCookies(signedIn, result);
    } catch (error) {
      logger.error(safeErrorFields(error), "demo login failed");
      return jsonError(503, "demo_unavailable", "Демо-вход сейчас недоступен. Попробуйте ещё раз.");
    }
  });
}
