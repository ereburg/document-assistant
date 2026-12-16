import { DEMO_SESSION_ID, SESSION_COOKIE } from "@/server/db/constants";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();
const reservedSessionIds = new Set([DEMO_SESSION_ID]);

let secretPromise: Promise<string> | undefined;

export function resetSessionSecretCache() {
  secretPromise = undefined;
}

export function sessionSecret() {
  secretPromise ??= resolveSessionSecret();
  return secretPromise;
}

async function resolveSessionSecret() {
  const configured = process.env.SESSION_SECRET?.trim() ?? "";
  if (configured.length >= 32) return configured;
  const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
  if (databaseUrl.length >= 16 && !databaseUrl.includes("embedded@127.0.0.1")) {
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode(`da-session-v1:${databaseUrl}`));
    return bytesToBase64Url(digest);
  }
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export function sessionCookieOptions() {
  return {
    httpOnly: true as const,
    sameSite: "lax" as const,
    path: "/",
    secure: process.env.NODE_ENV === "production",
  };
}

export function replaceCookie(header: string | null, name: string, value: string) {
  const kept = (header ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !part.startsWith(`${name}=`));
  kept.push(`${name}=${value}`);
  return kept.join("; ");
}

export async function signSessionToken(sessionId: string) {
  if (!UUID_PATTERN.test(sessionId) || reservedSessionIds.has(sessionId)) {
    throw new Error("Refusing to sign a reserved session id");
  }
  const signature = await mac(sessionId);
  return `${sessionId}.${signature}`;
}

export async function readSessionToken(token: string | undefined | null) {
  if (!token) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const sessionId = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  if (!UUID_PATTERN.test(sessionId) || reservedSessionIds.has(sessionId)) return null;
  const expected = await mac(sessionId);
  if (!fixedEqual(signature, expected)) return null;
  return sessionId;
}

export const proxyHeader = "x-da-session";

export { SESSION_COOKIE };

async function mac(sessionId: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(await sessionSecret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = await crypto.subtle.sign("HMAC", key, encoder.encode(sessionId));
  return bytesToBase64Url(signed);
}

function bytesToBase64Url(bytes: ArrayBuffer | Uint8Array) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const byte of view) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fixedEqual(left: string, right: string) {
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  const length = Math.max(a.length, b.length);
  let diff = a.length === b.length ? 0 : 1;
  for (let index = 0; index < length; index += 1) diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  return diff === 0;
}
