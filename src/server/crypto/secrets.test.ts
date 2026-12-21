import { afterEach, describe, expect, it, vi } from "vitest";
import { resetEncryptionKeyCache } from "./encryption-key";
import { decryptSecret, encryptSecret, keyHintFor } from "./secrets";

describe("AES-256-GCM BYOK secrets", () => {
  afterEach(() => {
    delete process.env.ENCRYPTION_KEY;
    delete process.env.PREVIOUS_ENCRYPTION_KEY;
    resetEncryptionKeyCache();
  });

  it("round-trips a key and never stores plaintext", () => {
    process.env.ENCRYPTION_KEY = "a".repeat(32);
    const encrypted = encryptSecret("super-secret-byok-key");
    expect(encrypted.encryptedApiKey).not.toContain("super-secret-byok-key");
    expect(encrypted.iv).toBeTruthy();
    expect(encrypted.authTag).toBeTruthy();
    expect(decryptSecret(encrypted)).toBe("super-secret-byok-key");
    expect(keyHintFor("super-secret-byok-key")).toBe("•••-key");
  });

  it("rejects a tampered auth tag", () => {
    process.env.ENCRYPTION_KEY = "b".repeat(32);
    const encrypted = encryptSecret("another-secret-key");
    expect(() => decryptSecret({ ...encrypted, authTag: Buffer.alloc(16).toString("base64") })).toThrow();
  });

  it("requires ENCRYPTION_KEY of at least 32 characters in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENCRYPTION_KEY", "");
    resetEncryptionKeyCache();
    const { encryptionKey } = await import("./encryption-key");
    expect(() => encryptionKey()).toThrow(/ENCRYPTION_KEY/);
    vi.unstubAllEnvs();
  });
});
