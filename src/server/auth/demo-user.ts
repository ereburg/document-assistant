import "server-only";

import { hkdfSync, randomBytes } from "node:crypto";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { and, eq, lt, ne } from "drizzle-orm";
import { DEMO_USER_EMAIL, DEMO_USER_ID, DEMO_USER_NAME } from "@/server/db/constants";
import { getDb } from "@/server/db/client";
import { account, documents, user } from "@/server/db/schema";
import { deleteUpload } from "@/server/ingest/storage";
import { logger } from "@/server/observability/logger";
import { safeErrorFields } from "@/server/observability/safe-error";
import { betterAuthSecret } from "./secret";

export const DEMO_ACCOUNT_TTL_MS = 24 * 60 * 60 * 1000;
export const DEMO_EMAIL_DOMAIN = "demo.document-assistant.local";

let cleanupDueAt = 0;
let cleanupInFlight: Promise<number> | null = null;

export function demoUserEmail() {
  return process.env.DEMO_USER_EMAIL?.trim() || DEMO_USER_EMAIL;
}

export function temporaryDemoEmail(id: string) {
  return `${id}@${DEMO_EMAIL_DOMAIN}`;
}

export function isReservedDemoEmail(email: string) {
  return email.trim().toLowerCase().endsWith(`@${DEMO_EMAIL_DOMAIN}`);
}

export function isDemoAccountEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  return normalized === demoUserEmail().toLowerCase() || isReservedDemoEmail(normalized);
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
  return Buffer.from(hkdfSync("sha256", secret, "document-assistant-demo", "password-v1", 32)).toString(
    "base64url",
  );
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
        ? (await db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1))[0]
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
    await db
      .update(account)
      .set({ password: await hashPassword(password) })
      .where(eq(account.id, credential.id));
  }

  return { id: DEMO_USER_ID, email: resolvedEmail };
}

export async function createTemporaryDemoUser() {
  const id = `demo-${crypto.randomUUID()}`;
  const email = temporaryDemoEmail(id);
  const password = randomBytes(32).toString("base64url");
  const passwordHash = await hashPassword(password);
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      id,
      name: DEMO_USER_NAME,
      email,
      emailVerified: true,
      role: "user",
      isDemo: true,
    });
    await tx.insert(account).values({
      id: crypto.randomUUID(),
      accountId: id,
      providerId: "credential",
      userId: id,
      password: passwordHash,
    });
  });
  return { id, email, password };
}

export async function cleanupExpiredDemoUsers(now = new Date(), removeFile = deleteUpload) {
  const cutoff = new Date(now.getTime() - DEMO_ACCOUNT_TTL_MS);
  const db = getDb();
  const expired = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.isDemo, true), ne(user.id, DEMO_USER_ID), lt(user.createdAt, cutoff)));

  let removed = 0;
  for (const row of expired) {
    try {
      const uploads = await db
        .select({ id: documents.id })
        .from(documents)
        .where(and(eq(documents.userId, row.id), eq(documents.isDemoCorpus, false)));
      let failed = false;
      for (const upload of uploads) {
        try {
          await removeFile(upload.id);
        } catch (error) {
          failed = true;
          logger.warn(
            { ...safeErrorFields(error), documentId: upload.id },
            "expired demo upload cleanup failed",
          );
        }
      }
      // Keep the owner and file references until every idempotent unlink succeeds.
      if (failed) continue;
      const result = await db
        .delete(user)
        .where(and(eq(user.id, row.id), eq(user.isDemo, true), lt(user.createdAt, cutoff)));
      removed += result.rowCount ?? 0;
    } catch (error) {
      logger.warn({ ...safeErrorFields(error), userId: row.id }, "expired demo account cleanup failed");
    }
  }
  return removed;
}

export function cleanupExpiredDemoUsersIfDue(now = new Date()) {
  if (cleanupInFlight) return cleanupInFlight;
  if (now.getTime() < cleanupDueAt) return Promise.resolve(0);
  cleanupInFlight = cleanupExpiredDemoUsers(now)
    .then((removed) => {
      cleanupDueAt = Date.now() + 60_000;
      return removed;
    })
    .finally(() => {
      cleanupInFlight = null;
    });
  return cleanupInFlight;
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
