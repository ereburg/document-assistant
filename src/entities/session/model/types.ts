export type AuthProvidersDto = {
  emailPassword: true;
  github: boolean;
  google: boolean;
  demo: true;
};

export type SessionUserDto = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  isDemo?: boolean;
};
