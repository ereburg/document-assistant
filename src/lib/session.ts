import { cookies, headers } from "next/headers";
import { SESSION_COOKIE } from "./db/constants";
import { sessionOwner } from "./session-token";

export async function getSessionId(): Promise<string> {
  const id =
    sessionOwner((await cookies()).get(SESSION_COOKIE)?.value) ??
    sessionOwner((await headers()).get("x-session-token") ?? undefined);
  if (!id) throw new Error("Missing session");
  return id;
}
