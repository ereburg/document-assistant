import "server-only";

import { headers } from "next/headers";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getAuth } from "./auth";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  emailVerified: boolean;
  isDemo: boolean;
  role: string;
};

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
