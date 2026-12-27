import "server-only";

import { and, eq } from "drizzle-orm";
import { byokAad, decryptSecret, encryptSecret, keyHintFor } from "@/server/crypto/secrets";
import { getDb } from "@/server/db/client";
import { userProviderSettings } from "@/server/db/schema";

export const byokProviderIds = ["openai", "openrouter", "yandex", "gigachat"] as const;
export type ByokProviderId = (typeof byokProviderIds)[number];

export type ByokPublicSettings = {
  providerId: ByokProviderId;
  isConfigured: boolean;
  keyHint: string | null;
  defaultModel: string | null;
};

export type ByokSecretSettings = {
  providerId: ByokProviderId;
  apiKey: string;
  defaultModel: string | null;
  extraConfig: Record<string, string>;
};

export class DemoReadonlyError extends Error {
  constructor() {
    super("demo_readonly");
    this.name = "DemoReadonlyError";
  }
}

function asProviderId(value: string): ByokProviderId | null {
  return (byokProviderIds as readonly string[]).includes(value) ? (value as ByokProviderId) : null;
}

function extraOf(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object") return {};
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === "string" && item.trim()) result[key] = item.trim();
  }
  return result;
}

export function emptyByokSettings(): ByokPublicSettings[] {
  return byokProviderIds.map((providerId) => ({
    providerId,
    isConfigured: false,
    keyHint: null,
    defaultModel: null,
  }));
}

export async function listByokSettings(userId: string): Promise<ByokPublicSettings[]> {
  const rows = await getDb()
    .select({
      providerId: userProviderSettings.providerId,
      keyHint: userProviderSettings.keyHint,
      defaultModel: userProviderSettings.defaultModel,
    })
    .from(userProviderSettings)
    .where(eq(userProviderSettings.userId, userId));
  const byId = new Map(rows.map((row) => [row.providerId, row]));
  return byokProviderIds.map((providerId) => {
    const row = byId.get(providerId);
    return {
      providerId,
      isConfigured: Boolean(row),
      keyHint: row?.keyHint ?? null,
      defaultModel: row?.defaultModel ?? null,
    };
  });
}

export async function saveByokSettings(input: {
  userId: string;
  providerId: string;
  apiKey: string;
  defaultModel?: string | null;
  extraConfig?: Record<string, string>;
  isDemo?: boolean;
}) {
  if (input.isDemo) throw new DemoReadonlyError();
  const providerId = asProviderId(input.providerId);
  if (!providerId) throw new Error("unknown_provider");
  const apiKey = input.apiKey.trim();
  if (apiKey.length < 8 || apiKey.length > 2000) throw new Error("invalid_key");
  const encrypted = await encryptSecret(apiKey, byokAad(input.userId, providerId));
  const values = {
    encryptedApiKey: encrypted.encryptedApiKey,
    iv: encrypted.iv,
    authTag: encrypted.authTag,
    keyVersion: encrypted.keyVersion,
    keyHint: keyHintFor(apiKey),
    defaultModel: input.defaultModel?.trim() || null,
    extraConfig: input.extraConfig ?? {},
    updatedAt: new Date(),
  };
  await getDb()
    .insert(userProviderSettings)
    .values({
      userId: input.userId,
      providerId,
      ...values,
    })
    .onConflictDoUpdate({
      target: [userProviderSettings.userId, userProviderSettings.providerId],
      set: values,
    });
  return {
    providerId,
    isConfigured: true,
    keyHint: values.keyHint,
    defaultModel: values.defaultModel,
  } satisfies ByokPublicSettings;
}

export async function deleteByokSettings(userId: string, providerId: string, isDemo = false) {
  if (isDemo) throw new DemoReadonlyError();
  const id = asProviderId(providerId);
  if (!id) return false;
  const deleted = await getDb()
    .delete(userProviderSettings)
    .where(and(eq(userProviderSettings.userId, userId), eq(userProviderSettings.providerId, id)))
    .returning({ id: userProviderSettings.id });
  return deleted.length > 0;
}

export async function readByokSecret(
  userId: string,
  providerId: string,
  isDemo = false,
): Promise<ByokSecretSettings | null> {
  if (isDemo) throw new DemoReadonlyError();
  const id = asProviderId(providerId);
  if (!id) return null;
  const [row] = await getDb()
    .select()
    .from(userProviderSettings)
    .where(and(eq(userProviderSettings.userId, userId), eq(userProviderSettings.providerId, id)))
    .limit(1);
  if (!row) return null;
  const payload = {
    encryptedApiKey: row.encryptedApiKey,
    iv: row.iv,
    authTag: row.authTag,
    keyVersion: row.keyVersion,
  };
  const decrypted = await decryptSecret(payload, byokAad(userId, id));
  if (decrypted.usedPreviousKey) {
    const encrypted = await encryptSecret(decrypted.plaintext, byokAad(userId, id));
    await getDb()
      .update(userProviderSettings)
      .set({
        encryptedApiKey: encrypted.encryptedApiKey,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        keyVersion: encrypted.keyVersion,
        updatedAt: new Date(),
      })
      .where(eq(userProviderSettings.id, row.id));
  }
  return {
    providerId: id,
    apiKey: decrypted.plaintext,
    defaultModel: row.defaultModel,
    extraConfig: extraOf(row.extraConfig),
  };
}
