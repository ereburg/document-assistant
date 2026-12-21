import "server-only";

export type EnabledAuthProviders = {
  emailPassword: true;
  github: boolean;
  google: boolean;
  demo: true;
};

function pairConfigured(id: string | undefined, secret: string | undefined) {
  return Boolean(id?.trim() && secret?.trim());
}

export function enabledAuthProviders(): EnabledAuthProviders {
  return {
    emailPassword: true,
    github: pairConfigured(process.env.GITHUB_CLIENT_ID, process.env.GITHUB_CLIENT_SECRET),
    google: pairConfigured(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET),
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
