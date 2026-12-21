import "server-only";

const encoder = new TextEncoder();

let secretPromise: Promise<string> | undefined;

export function resetAuthSecretCache() {
  secretPromise = undefined;
}

export function betterAuthSecret() {
  secretPromise ??= resolveBetterAuthSecret();
  return secretPromise;
}

async function resolveBetterAuthSecret() {
  const configured = process.env.BETTER_AUTH_SECRET?.trim() ?? "";
  if (configured.length >= 32) return configured;
  if (process.env.NODE_ENV === "production" && configured.length > 0) {
    throw new Error("BETTER_AUTH_SECRET must be at least 32 characters");
  }
  const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
  if (databaseUrl.length >= 16 && !databaseUrl.includes("embedded@127.0.0.1")) {
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode(`da-better-auth-v1:${databaseUrl}`));
    return bytesToBase64Url(digest);
  }
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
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
