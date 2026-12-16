import { NextResponse, type NextRequest } from "next/server";
import { proxyHeader, readSessionToken, replaceCookie, SESSION_COOKIE, sessionCookieOptions, signSessionToken } from "@/server/session/session-token";

export async function proxy(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  requestHeaders.set("x-request-id", requestId);

  const current = await readSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  const sessionId = current ?? crypto.randomUUID();
  const signed = await signSessionToken(sessionId);
  requestHeaders.set("cookie", replaceCookie(request.headers.get("cookie"), SESSION_COOKIE, signed));
  requestHeaders.set(proxyHeader, signed);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set("x-request-id", requestId);
  if (!current) {
    response.cookies.set({
      name: SESSION_COOKIE,
      value: signed,
      ...sessionCookieOptions(),
    });
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
