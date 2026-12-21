import "server-only";

let ephemeralKey: string | undefined;

export function resetEncryptionKeyCache() {
  ephemeralKey = undefined;
}

function isProductionRuntime() {
  return process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build";
}

function randomKey() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString("base64url");
}

export function encryptionKey() {
  const configured = process.env.ENCRYPTION_KEY?.trim() ?? "";
  if (configured.length >= 32) return configured;
  if (isProductionRuntime()) {
    throw new Error("ENCRYPTION_KEY must be set and at least 32 characters in production");
  }
  ephemeralKey ??= randomKey();
  return ephemeralKey;
}

export function previousEncryptionKey() {
  const configured = process.env.PREVIOUS_ENCRYPTION_KEY?.trim() ?? "";
  return configured.length >= 32 ? configured : null;
}

export function assertEncryptionKeyConfigured() {
  encryptionKey();
}
