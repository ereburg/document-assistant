import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export function leadSigningSecret() {
  const configured = process.env.TOOL_APPROVAL_SECRET?.trim() ?? "";
  if (configured.length > 0) return configured;
  const databaseUrl = process.env.DATABASE_URL?.trim() || "embedded";
  return createHash("sha256").update(`lead-v1:${databaseUrl}`).digest("hex");
}

export function signLeadBody(body: string) {
  return createHmac("sha256", leadSigningSecret()).update(body).digest("hex");
}

export function leadBodyIsSigned(body: string, signature: string | null) {
  if (!signature) return false;
  const expected = signLeadBody(body);
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}
