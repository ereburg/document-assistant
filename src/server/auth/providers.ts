import { demoPolicy } from "@/server/config/demo-mode";
import "server-only";

import type { AuthProvidersDto } from "@/entities/session";

export function enabledAuthProviders(): AuthProvidersDto {
  const policy = demoPolicy();
  return {
    emailPassword: policy.email,
    registration: policy.registration,
    github: policy.github,
    google: policy.google,
    demo: true,
  };
}

export function socialProvidersConfig() {
  const enabled = enabledAuthProviders();
  const providers: {
    github?: { clientId: string; clientSecret: string };
    google?: { clientId: string; clientSecret: string; requireEmailVerification: true };
  } = {};
  if (enabled.github) {
    providers.github = {
      clientId: process.env.GITHUB_CLIENT_ID!.trim(),
      clientSecret: process.env.GITHUB_CLIENT_SECRET!.trim(),
    };
  }
  if (enabled.google) {
    providers.google = {
      clientId: process.env.GOOGLE_CLIENT_ID!.trim(),
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      requireEmailVerification: true,
    };
  }
  return providers;
}
