import "server-only";

import { randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { DEMO_USER_EMAIL, DEMO_USER_ID, DEMO_USER_NAME } from "@/server/db/constants";
import { getDb } from "@/server/db/client";
import { account, user } from "@/server/db/schema";

const globalForDemo = globalThis as typeof globalThis & {
  documentAssistantDemoPassword?: string;
};

export function demoUserEmail() {
  return process.env.DEMO_USER_EMAIL?.trim() || DEMO_USER_EMAIL;
}

export function isDemoAccountEmail(email: string) {
  return email.trim().toLowerCase() === demoUserEmail().toLowerCase();
}

export async function demoUserPassword() {
  const configured = process.env.DEMO_USER_PASSWORD?.trim() ?? "";
  if (configured.length >= 8) return configured;
  globalForDemo.documentAssistantDemoPassword ??= randomBytes(32).toString("base64url");
  return globalForDemo.documentAssistantDemoPassword;
}

export async function ensureDemoUser() {
  const db = getDb();
  const email = demoUserEmail();
  const password = await demoUserPassword();
  const passwordHash = await hashPassword(password);

  const [existing] = await db.select().from(user).where(eq(user.email, email)).limit(1);
  const userId = existing?.id ?? DEMO_USER_ID;

  if (!existing) {
    await db.insert(user).values({
      id: DEMO_USER_ID,
      name: DEMO_USER_NAME,
      email,
      emailVerified: true,
      role: "user",
      isDemo: true,
    });
  } else if (!existing.isDemo || !existing.emailVerified || existing.name !== DEMO_USER_NAME) {
    await db.update(user).set({ isDemo: true, emailVerified: true, name: DEMO_USER_NAME }).where(eq(user.id, existing.id));
  }

  const [credential] = await db
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
    .limit(1);

  if (!credential) {
    await db.insert(account).values({
      id: crypto.randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: passwordHash,
    });
  } else {
    await db.update(account).set({ password: passwordHash }).where(eq(account.id, credential.id));
  }

  return { id: userId, email };
}
