import { demoPolicy } from "@/server/config/demo-mode";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getAuth } from "@/server/auth/auth";
import { addressRateSubject, takeRateLimit } from "@/server/rate-limit/pg-rate-limit";
import { jsonError, rateLimitedError } from "../lib/json-error";

async function handle(request: Request) {
  const policy = demoPolicy();
  const path = new URL(request.url).pathname.replace(/\/+$/, "");
  const signUp = request.method === "POST" && path.endsWith("/sign-up/email");
  // Demo sign-in uses a separate handler. Guests only need session lookup and sign-out here.
  const guestOnly = !policy.email && !policy.oauth;
  if (
    policy.active &&
    ((guestOnly && !["/api/auth/get-session", "/api/auth/sign-out"].includes(path)) ||
      (signUp && !policy.registration) ||
      (path.endsWith("/sign-in/email") && !policy.email) ||
      (path.endsWith("/sign-in/social") && !policy.oauth))
  ) {
    return jsonError(403, "auth_disabled", "Этот способ входа отключён.");
  }
  await ensureDatabase();
  if (signUp) {
    const limited = await takeRateLimit(addressRateSubject(request.headers), "auth_signup");
    if (!limited.ok) return rateLimitedError(limited.retryAfterSeconds, limited.message);
  }
  return (await getAuth()).handler(request);
}

export const GET = handle;
export const POST = handle;
