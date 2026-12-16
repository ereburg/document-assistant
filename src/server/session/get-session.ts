import { cookies, headers } from "next/headers";
import { DEMO_SESSION_ID } from "../db/constants";
import { proxyHeader, readSessionToken, SESSION_COOKIE, sessionCookieOptions, signSessionToken } from "./session-token";

export async function getSessionId(): Promise<string> {
  const headerStore = await headers();
  const jar = await cookies();
  const fromProxy = await readSessionToken(headerStore.get(proxyHeader));
  const fromCookie = await readSessionToken(jar.get(SESSION_COOKIE)?.value);
  const sessionId = fromProxy ?? fromCookie;
  if (sessionId && sessionId !== DEMO_SESSION_ID) return sessionId;

  const created = crypto.randomUUID();
  jar.set(SESSION_COOKIE, await signSessionToken(created), sessionCookieOptions());
  return created;
}
