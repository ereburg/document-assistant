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

function configuredDemoPassword() {
  const configured = process.env.DEMO_USER_PASSWORD?.trim() ?? "";
  return configured.length >= 8 ? configured : "";
}

export async function demoUserPassword() {
  const configured = configuredDemoPassword();
  if (configured) return configured;
  globalForDemo.documentAssistantDemoPassword ??= randomBytes(32).toString("base64url");
  return globalForDemo.documentAssistantDemoPassword;
}

export async function ensureDemoUser() {
  const db = getDb();
  const email = demoUserEmail();
  const configuredPassword = configuredDemoPassword();

  const [existing] = await db.select().from(user).where(eq(user.id, DEMO_USER_ID)).limit(1);

  if (!existing) {
    await db.insert(user).values({
      id: DEMO_USER_ID,
      name: DEMO_USER_NAME,
      email,
      emailVerified: true,
      role: "user",
      isDemo: true,
    });
  } else {
    const emailTaken =
      existing.email.toLowerCase() !== email.toLowerCase()
        ? (
            await db
              .select({ id: user.id })
              .from(user)
              .where(eq(user.email, email))
              .limit(1)
          )[0]
        : undefined;
    const nextEmail = emailTaken && emailTaken.id !== DEMO_USER_ID ? existing.email : email;
    if (
      !existing.isDemo ||
      !existing.emailVerified ||
      existing.name !== DEMO_USER_NAME ||
      existing.email !== nextEmail
    ) {
      await db
        .update(user)
        .set({ isDemo: true, emailVerified: true, name: DEMO_USER_NAME, email: nextEmail })
        .where(eq(user.id, DEMO_USER_ID));
    }
  }

  const [demo] = await db.select({ email: user.email }).from(user).where(eq(user.id, DEMO_USER_ID)).limit(1);
  const resolvedEmail = demo?.email ?? email;

  const [credential] = await db
    .select({ id: account.id, password: account.password })
    .from(account)
    .where(and(eq(account.userId, DEMO_USER_ID), eq(account.providerId, "credential")))
    .limit(1);

  if (!credential) {
    const password = configuredPassword || (await demoUserPassword());
    await db.insert(account).values({
      id: crypto.randomUUID(),
      accountId: DEMO_USER_ID,
      providerId: "credential",
      userId: DEMO_USER_ID,
      password: await hashPassword(password),
    });
  } else if (configuredPassword) {
    await db.update(account).set({ password: await hashPassword(configuredPassword) }).where(eq(account.id, credential.id));
  }

  return { id: DEMO_USER_ID, email: resolvedEmail };
}
