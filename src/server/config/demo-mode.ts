import "server-only";

function flag(name: string) {
  const value = process.env[name]?.trim();
  if (!value || value === "false") return false;
  if (value === "true") return true;
  throw new Error(name + " must be true or false");
}

// Runtime policy. A full installation ignores the public demo overrides.
export function demoPolicy() {
  const active = flag("DEMO_MODE");
  const registration = !active || flag("DEMO_ALLOW_REGISTRATION");
  const email = registration || flag("DEMO_ALLOW_EMAIL_LOGIN");
  const oauth = !active || flag("DEMO_ALLOW_OAUTH");
  const github =
    oauth && Boolean(process.env.GITHUB_CLIENT_ID?.trim() && process.env.GITHUB_CLIENT_SECRET?.trim());
  const google =
    oauth && Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
  return {
    active,
    registration,
    email,
    github,
    google,
    oauth: github || google,
    personalKeys: !active || ((email || github || google) && flag("DEMO_ALLOW_PERSONAL_KEYS")),
    sharedOpenRouter: !active || flag("DEMO_ALLOW_OPENROUTER"),
  };
}
