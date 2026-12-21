import "server-only";

import { headers } from "next/headers";
import type { SessionUserDto } from "@/entities/session";
import { ensureDatabase } from "@/server/db/bootstrap";
import { logger } from "@/server/observability/logger";
import { safeErrorFields } from "@/server/observability/safe-error";
import { cleanupExpiredDemoUsersIfDue, temporaryDemoExpired } from "./demo-user";
import { getAuth } from "./auth";

export type SessionUser = SessionUserDto;

function asSessionUser(user: {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  emailVerified: boolean;
  isDemo?: boolean | null;
  role?: string | null;
}): SessionUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image,
    emailVerified: user.emailVerified,
    isDemo: Boolean(user.isDemo),
    role: user.role || "user",
  };
}

export async function getSessionUser(source?: Headers | Request): Promise<SessionUser | null> {
  await ensureDatabase();
  const requestHeaders = source instanceof Request ? source.headers : (source ?? (await headers()));
  const session = await (await getAuth()).api.getSession({ headers: requestHeaders });
  if (!session?.user) return null;
  void cleanupExpiredDemoUsersIfDue().catch((error: unknown) => {
    logger.warn(safeErrorFields(error), "expired demo cleanup failed");
  });
  if (await temporaryDemoExpired(session.user.id)) return null;
  return asSessionUser(session.user);
}

export async function requireUser(source?: Headers | Request): Promise<SessionUser> {
  const user = await getSessionUser(source);
  if (!user) {
    const error = new Error("unauthorized");
    error.name = "UnauthorizedError";
    throw error;
  }
  return user;
}

export function isUnauthorizedError(error: unknown) {
  return error instanceof Error && error.name === "UnauthorizedError";
}
