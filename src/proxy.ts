import { NextResponse, type NextRequest } from "next/server";
import { readAuthSessionCookie } from "@/server/auth/session-cookie";

function isPublicPath(pathname: string) {
  if (pathname === "/api/health" || pathname === "/api/ready") return true;
  if (pathname.startsWith("/api/auth/")) return true;
  return (
    pathname === "/login" ||
    pathname.startsWith("/login/") ||
    pathname === "/register" ||
    pathname.startsWith("/register/")
  );
}

export async function proxy(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  requestHeaders.set("x-request-id", requestId);

  const pathname = request.nextUrl.pathname;
  const sessionCookie = readAuthSessionCookie(request);
  const isApi = pathname.startsWith("/api/");

  if (!sessionCookie && !isPublicPath(pathname) && !isApi) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname + request.nextUrl.search);
    const redirect = NextResponse.redirect(login);
    redirect.headers.set("x-request-id", requestId);
    return redirect;
  }

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set("x-request-id", requestId);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
