import "server-only";

let secretPromise: Promise<string> | undefined;
let ephemeralSecret: string | undefined;

export function resetAuthSecretCache() {
  secretPromise = undefined;
  ephemeralSecret = undefined;
}

export function betterAuthSecret() {
  secretPromise ??= resolveBetterAuthSecret();
  return secretPromise;
}

function isProductionRuntime() {
  return process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build";
}

async function resolveBetterAuthSecret() {
  const configured = process.env.BETTER_AUTH_SECRET?.trim() ?? "";
  if (configured.length >= 32) return configured;
  if (isProductionRuntime()) {
    throw new Error("BETTER_AUTH_SECRET must be set and at least 32 characters in production");
  }
  if (!ephemeralSecret) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    ephemeralSecret = bytesToBase64Url(bytes);
  }
  return ephemeralSecret;
}

export function betterAuthUrl() {
  const configured = process.env.BETTER_AUTH_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL.replace(/\/$/, "")}`;
  return "http://localhost:3000";
}

function bytesToBase64Url(bytes: ArrayBuffer | Uint8Array) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const byte of view) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
