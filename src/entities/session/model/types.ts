export const oauthProviders = ["github", "google"] as const;
export type OAuthProvider = (typeof oauthProviders)[number];

export type AuthProvidersDto = {
  emailPassword: boolean;
  registration: boolean;
  github: boolean;
  google: boolean;
  demo: true;
};

export type SessionUserDto = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  emailVerified: boolean;
  isDemo: boolean;
  role: string;
};
