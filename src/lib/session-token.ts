import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { uploadsDir } from "./ingest/storage";

let cached: Buffer | undefined;

// Local installations share the uploads volume across restarts and processes.
function signingKey() {
  if (cached) return cached;
  const configured = process.env.SESSION_SECRET;
  if (configured) {
    if (Buffer.byteLength(configured) < 32) throw new Error("SESSION_SECRET must be at least 32 bytes");
    return (cached = Buffer.from(configured));
  }
  const file = path.join(uploadsDir(), ".session-key");
  try {
    cached = readFileSync(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    mkdirSync(uploadsDir(), { recursive: true });
    const temp = file + "." + randomUUID();
    writeFileSync(temp, randomBytes(32), { mode: 0o600, flag: "wx" });
    try {
      linkSync(temp, file);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    } finally {
      unlinkSync(temp);
    }
    cached = readFileSync(file);
  }
  if (cached.length !== 32) {
    cached = undefined;
    throw new Error("Invalid session key");
  }
  return cached;
}

export function signature(value: string) {
  return createHmac("sha256", signingKey()).update(value).digest("base64url");
}

export function newSession() {
  const id = randomUUID();
  return id + "." + signature("session:" + id);
}

export function sessionOwner(token?: string) {
  if (!token || !/^[0-9a-f-]{36}\.[\w-]{43}$/.test(token)) return null;
  const [id, mac] = token.split(".");
  return timingSafeEqual(Buffer.from(mac), Buffer.from(signature("session:" + id))) ? id : null;
}
