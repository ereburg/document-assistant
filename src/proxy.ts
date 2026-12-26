import { newSession, sessionOwner } from "@/lib/session-token";
import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/db/constants";

export function proxy(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  requestHeaders.set("x-request-id", requestId);

  const cookie = request.cookies.get(SESSION_COOKIE)?.value;
  const token = sessionOwner(cookie) ? cookie! : newSession();
  requestHeaders.set("x-session-token", token);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set("x-request-id", requestId);

  if (cookie !== token) {
    response.cookies.set({
      name: SESSION_COOKIE,
      value: token,
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
    });
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
