import { demoPolicy } from "@/server/config/demo-mode";
import "server-only";

import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import type { OAuthProvider } from "@/entities/session";
import { getDb } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import { isDemoAccountEmail } from "./demo-user";

const trustedOAuthProviders: OAuthProvider[] = ["github", "google"];
import { isDemoCredentialSignInAllowed } from "./demo-sign-in-gate";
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
      disableSignUp: !demoPolicy().registration,
      minPasswordLength: 8,
    },
    socialProviders: socialProvidersConfig(),
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: trustedOAuthProviders,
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
    advanced: {
      useSecureCookies: process.env.NODE_ENV === "production",
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/email" && ctx.path !== "/sign-up/email") return;
        const email = typeof ctx.body?.email === "string" ? ctx.body.email : "";
        if (!isDemoAccountEmail(email)) {
          const policy = demoPolicy();
          if (ctx.path === "/sign-up/email" ? !policy.registration : !policy.email)
            throw new APIError("FORBIDDEN", { message: "Email authentication disabled" });
          return;
        }
        if (ctx.path === "/sign-in/email" && isDemoCredentialSignInAllowed()) return;
        throw new APIError("FORBIDDEN", {
          message: "Demo account cannot be used with email sign-in",
        });
      }),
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
