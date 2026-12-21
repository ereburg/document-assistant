import { ensureDatabase } from "@/server/db/bootstrap";
import { getAuth } from "@/server/auth/auth";
import { addressRateSubject, takeRateLimit } from "@/server/rate-limit/pg-rate-limit";
import { rateLimitedError } from "../lib/json-error";

function isEmailSignUp(request: Request) {
  if (request.method !== "POST") return false;
  const pathname = new URL(request.url).pathname.replace(/\/$/, "");
  return pathname.endsWith("/sign-up/email");
}

async function handle(request: Request) {
  await ensureDatabase();
  if (isEmailSignUp(request)) {
    const limited = await takeRateLimit(addressRateSubject(request.headers), "auth_signup");
    if (!limited.ok) return rateLimitedError(limited.retryAfterSeconds, limited.message);
  }
  return (await getAuth()).handler(request);
}

export const GET = handle;
export const POST = handle;
