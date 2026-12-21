import "server-only";

import { hkdfSync } from "node:crypto";
import { betterAuthSecret } from "@/server/auth/secret";

const KEY_BYTES = 32;
const DERIVE_SALT = "document-assistant-encryption";
const DERIVE_INFO = "encryption-key-v1";

export function resetEncryptionKeyCache() {
  // Keys are resolved from env / BETTER_AUTH_SECRET on every call.
}

function isProductionRuntime() {
  return process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build";
}

function configuredKey(name: "ENCRYPTION_KEY" | "PREVIOUS_ENCRYPTION_KEY" | "PREVIOUS_ENCRYPTION_SECRET") {
  return process.env[name]?.trim() ?? "";
}

function deriveFromSecret(secret: string) {
  return Buffer.from(hkdfSync("sha256", secret, DERIVE_SALT, DERIVE_INFO, KEY_BYTES)).toString("base64url");
}

function assertConfiguredLength(value: string, name: string) {
  if (value.length >= 32) return value;
  if (isProductionRuntime()) {
    throw new Error(`${name} must be at least 32 characters in production`);
  }
  return "";
}

export async function encryptionKey() {
  const configured = configuredKey("ENCRYPTION_KEY");
  if (configured) {
    const valid = assertConfiguredLength(configured, "ENCRYPTION_KEY");
    if (valid) return valid;
  } else if (isProductionRuntime() && !(process.env.BETTER_AUTH_SECRET?.trim())) {
    throw new Error("ENCRYPTION_KEY must be set and at least 32 characters in production");
  }
  return deriveFromSecret(await betterAuthSecret());
}

export async function previousEncryptionKey() {
  const previousKey = configuredKey("PREVIOUS_ENCRYPTION_KEY");
  if (previousKey) {
    const valid = assertConfiguredLength(previousKey, "PREVIOUS_ENCRYPTION_KEY");
    return valid || null;
  }
  const previousSecret = configuredKey("PREVIOUS_ENCRYPTION_SECRET");
  if (previousSecret) {
    const valid = assertConfiguredLength(previousSecret, "PREVIOUS_ENCRYPTION_SECRET");
    return valid ? deriveFromSecret(valid) : null;
  }
  return null;
}

export async function assertEncryptionKeyConfigured() {
  await encryptionKey();
}
