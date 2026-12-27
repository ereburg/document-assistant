import { afterEach, describe, expect, it, vi } from "bun:test";
import { resetAuthSecretCache } from "@/server/auth/secret";
import { resetEncryptionKeyCache } from "./encryption-key";
import { byokAad, decryptSecret, encryptSecret, keyHintFor } from "./secrets";

describe("AES-256-GCM BYOK secrets", () => {
  afterEach(() => {
    delete process.env.ENCRYPTION_KEY;
    delete process.env.PREVIOUS_ENCRYPTION_KEY;
    delete process.env.PREVIOUS_ENCRYPTION_SECRET;
    resetEncryptionKeyCache();
    resetAuthSecretCache();
    vi.unstubAllEnvs();
  });

  it("round-trips a key and never stores plaintext", async () => {
    process.env.ENCRYPTION_KEY = "a".repeat(32);
    process.env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    const aad = byokAad("user-1", "openai");
    const encrypted = await encryptSecret("super-secret-byok-key", aad);
    expect(encrypted.encryptedApiKey).not.toContain("super-secret-byok-key");
    expect(encrypted.iv).toBeTruthy();
    expect(encrypted.authTag).toBeTruthy();
    await expect(decryptSecret(encrypted, aad)).resolves.toEqual({
      plaintext: "super-secret-byok-key",
      usedPreviousKey: false,
    });
    expect(keyHintFor("super-secret-byok-key")).toBe("•••-key");
  });

  it("rejects a tampered auth tag and a mismatched AAD", async () => {
    process.env.ENCRYPTION_KEY = "b".repeat(32);
    const encrypted = await encryptSecret("another-secret-key", byokAad("user-1", "openai"));
    await expect(
      decryptSecret(
        { ...encrypted, authTag: Buffer.alloc(16).toString("base64") },
        byokAad("user-1", "openai"),
      ),
    ).rejects.toThrow();
    await expect(decryptSecret(encrypted, byokAad("user-2", "openai"))).rejects.toThrow();
  });

  it("decrypts with the previous key and reports usedPreviousKey", async () => {
    process.env.ENCRYPTION_KEY = "c".repeat(32);
    const encrypted = await encryptSecret("rotated-secret-key", byokAad("user-1", "openai"));
    process.env.ENCRYPTION_KEY = "d".repeat(32);
    process.env.PREVIOUS_ENCRYPTION_KEY = "c".repeat(32);
    await expect(decryptSecret(encrypted, byokAad("user-1", "openai"))).resolves.toEqual({
      plaintext: "rotated-secret-key",
      usedPreviousKey: true,
    });
  });

  it("derives a key from BETTER_AUTH_SECRET when ENCRYPTION_KEY is empty", async () => {
    delete process.env.ENCRYPTION_KEY;
    process.env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    resetAuthSecretCache();
    const encrypted = await encryptSecret("derived-secret-key", byokAad("user-1", "openai"));
    await expect(decryptSecret(encrypted, byokAad("user-1", "openai"))).resolves.toMatchObject({
      plaintext: "derived-secret-key",
    });
  });

  it("rejects a short ENCRYPTION_KEY in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENCRYPTION_KEY", "short");
    const { encryptionKey } = await import("./encryption-key");
    await expect(encryptionKey()).rejects.toThrow(/ENCRYPTION_KEY/);
  });
});
