import "server-only";

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { encryptionKey, previousEncryptionKey } from "./encryption-key";

const KEY_BYTES = 32;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const HKDF_SALT = "document-assistant-byok";
const HKDF_INFO = "aes-256-gcm-v1";

export type EncryptedSecret = {
  encryptedApiKey: string;
  iv: string;
  authTag: string;
  keyVersion: number;
};

export type DecryptedSecret = {
  plaintext: string;
  usedPreviousKey: boolean;
};

function deriveKey(secret: string) {
  return Buffer.from(hkdfSync("sha256", secret, HKDF_SALT, HKDF_INFO, KEY_BYTES));
}

export function byokAad(userId: string, providerId: string) {
  return `${userId}:${providerId}`;
}

export function keyHintFor(secret: string) {
  const trimmed = secret.trim();
  const tail = trimmed.slice(-4);
  return `•••${tail || "****"}`;
}

export async function encryptSecret(
  plaintext: string,
  aad: string,
  secret?: string,
): Promise<EncryptedSecret> {
  const keyMaterial = secret ?? (await encryptionKey());
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(keyMaterial), iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    encryptedApiKey: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    keyVersion: 1,
  };
}

function decryptWith(secret: string, payload: EncryptedSecret, aad: string) {
  const iv = Buffer.from(payload.iv, "base64");
  const authTag = Buffer.from(payload.authTag, "base64");
  if (iv.length !== IV_BYTES || authTag.length !== AUTH_TAG_BYTES) {
    throw new Error("invalid_ciphertext");
  }
  const decipher = createDecipheriv("aes-256-gcm", deriveKey(secret), iv);
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.encryptedApiKey, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export async function decryptSecret(payload: EncryptedSecret, aad: string): Promise<DecryptedSecret> {
  const current = await encryptionKey();
  try {
    return { plaintext: decryptWith(current, payload, aad), usedPreviousKey: false };
  } catch (error) {
    const previous = await previousEncryptionKey();
    if (!previous) throw error;
    return { plaintext: decryptWith(previous, payload, aad), usedPreviousKey: true };
  }
}
