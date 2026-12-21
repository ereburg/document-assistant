import "server-only";

import { getSessionCookie } from "better-auth/cookies";

export function readAuthSessionCookie(request: Request) {
  return getSessionCookie(request);
}
