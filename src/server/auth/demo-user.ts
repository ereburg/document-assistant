import "server-only";

import { hkdfSync, randomBytes } from "node:crypto";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { and, eq, lt, ne } from "drizzle-orm";
import { DEMO_USER_EMAIL, DEMO_USER_ID, DEMO_USER_NAME } from "@/server/db/constants";
import { getDb } from "@/server/db/client";
import { account, documents, user } from "@/server/db/schema";
import { deleteUpload } from "@/server/ingest/storage";
import { betterAuthSecret } from "./secret";

export const DEMO_ACCOUNT_TTL_MS = 24 * 60 * 60 * 1000;

const TEMP_DEMO_EMAIL = /^demo-[0-9a-f-]{36}@demo\.document-assistant\.local$/;

let cleanupDueAt = 0;

export function demoUserEmail() {
  return process.env.DEMO_USER_EMAIL?.trim() || DEMO_USER_EMAIL;
}

export function isDemoAccountEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  return normalized === demoUserEmail().toLowerCase() || TEMP_DEMO_EMAIL.test(normalized);
}

export function demoAccountExpired(createdAt: Date, now = new Date()) {
  return now.getTime() - createdAt.getTime() >= DEMO_ACCOUNT_TTL_MS;
}

function configuredDemoPassword() {
  const configured = process.env.DEMO_USER_PASSWORD?.trim() ?? "";
  return configured.length >= 8 ? configured : "";
}

export async function demoUserPassword() {
  const configured = configuredDemoPassword();
  if (configured) return configured;
  const secret = await betterAuthSecret();
  return Buffer.from(hkdfSync("sha256", secret, "document-assistant-demo", "password-v1", 32)).toString("base64url");
}

export async function ensureDemoUser() {
  const db = getDb();
  const email = demoUserEmail();
  const password = await demoUserPassword();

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
    await db.insert(account).values({
      id: crypto.randomUUID(),
      accountId: DEMO_USER_ID,
      providerId: "credential",
      userId: DEMO_USER_ID,
      password: await hashPassword(password),
    });
  } else if (!credential.password || !(await verifyPassword({ hash: credential.password, password }))) {
    await db.update(account).set({ password: await hashPassword(password) }).where(eq(account.id, credential.id));
  }

  return { id: DEMO_USER_ID, email: resolvedEmail };
}

export async function createTemporaryDemoUser() {
  const id = `demo-${crypto.randomUUID()}`;
  const email = `${id}@demo.document-assistant.local`;
  const password = randomBytes(32).toString("base64url");
  const db = getDb();
  await db.insert(user).values({
    id,
    name: DEMO_USER_NAME,
    email,
    emailVerified: true,
    role: "user",
    isDemo: true,
  });
  await db.insert(account).values({
    id: crypto.randomUUID(),
    accountId: id,
    providerId: "credential",
    userId: id,
    password: await hashPassword(password),
  });
  return { id, email, password };
}

export async function cleanupExpiredDemoUsers(now = new Date()) {
  const cutoff = new Date(now.getTime() - DEMO_ACCOUNT_TTL_MS);
  const db = getDb();
  const expired = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.isDemo, true), ne(user.id, DEMO_USER_ID), lt(user.createdAt, cutoff)));

  for (const row of expired) {
    const uploads = await db
      .select({ id: documents.id })
      .from(documents)
      .where(and(eq(documents.userId, row.id), eq(documents.isDemoCorpus, false)));
    for (const upload of uploads) await deleteUpload(upload.id);
    await db.delete(user).where(eq(user.id, row.id));
  }
  return expired.length;
}

export async function cleanupExpiredDemoUsersIfDue(now = new Date()) {
  if (now.getTime() < cleanupDueAt) return 0;
  cleanupDueAt = now.getTime() + 60_000;
  return cleanupExpiredDemoUsers(now);
}

export async function temporaryDemoExpired(userId: string, now = new Date()) {
  if (userId === DEMO_USER_ID) return false;
  const [row] = await getDb()
    .select({ createdAt: user.createdAt, isDemo: user.isDemo })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!row?.isDemo) return false;
  return demoAccountExpired(row.createdAt, now);
}
