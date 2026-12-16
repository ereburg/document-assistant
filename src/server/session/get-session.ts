import { cookies, headers } from "next/headers";
import { SESSION_COOKIE } from "../db/constants";

export async function getSessionId(): Promise<string> {
  const jar = await cookies();
  const existing = jar.get(SESSION_COOKIE)?.value;
  if (existing) return existing;

  const headerStore = await headers();
  const fromProxy = headerStore.get("x-session-id");
  if (fromProxy) return fromProxy;

  const created = crypto.randomUUID();
  jar.set(SESSION_COOKIE, created, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
  });
  return created;
}
