import "server-only";

import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import { socialProvidersConfig } from "./providers";
import { betterAuthSecret, betterAuthUrl } from "./secret";

function createAuth() {
  return betterAuth({
    appName: "Document Assistant",
    baseURL: betterAuthUrl(),
    secret: process.env.BETTER_AUTH_SECRET?.trim() || undefined,
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema,
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
    },
    socialProviders: socialProvidersConfig(),
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ["github", "google"],
        requireLocalEmailVerified: true,
      },
    },
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "user",
          input: false,
        },
        isDemo: {
          type: "boolean",
          required: false,
          defaultValue: false,
          input: false,
        },
      },
    },
    trustedOrigins: [betterAuthUrl()],
    plugins: [nextCookies()],
  });
}

type AuthInstance = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as typeof globalThis & {
  documentAssistantAuth?: AuthInstance;
  documentAssistantAuthSecret?: string;
};

export async function getAuth(): Promise<AuthInstance> {
  const secret = await betterAuthSecret();
  if (!process.env.BETTER_AUTH_SECRET?.trim()) {
    process.env.BETTER_AUTH_SECRET = secret;
  }
  if (!globalForAuth.documentAssistantAuth || globalForAuth.documentAssistantAuthSecret !== secret) {
    process.env.BETTER_AUTH_SECRET = secret;
    globalForAuth.documentAssistantAuth = createAuth();
    globalForAuth.documentAssistantAuthSecret = secret;
  }
  return globalForAuth.documentAssistantAuth;
}

export function resetAuthCache() {
  globalForAuth.documentAssistantAuth = undefined;
  globalForAuth.documentAssistantAuthSecret = undefined;
}
