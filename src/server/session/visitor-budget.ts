import { createHash } from "node:crypto";

const limits = { chat: 80, upload: 8 } as const;
type Kind = keyof typeof limits;
type Bucket = { day: string; chat: number; upload: number };

const buckets = new Map<string, Bucket>();

export function visitorAddressKey(headers: { get(name: string): string | null }) {
  const real = headers.get("x-real-ip")?.trim();
  if (real) return hashKey(real);
  const forwarded = headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .at(-1);
  return hashKey(forwarded || "unknown");
}

export function takeVisitorBudget(key: string, kind: Kind, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const current = buckets.get(key);
  const bucket = current && current.day === day ? current : { day, chat: 0, upload: 0 };
  if (bucket[kind] >= limits[kind]) {
    return {
      ok: false as const,
      message: kind === "upload" ? "Слишком много загрузок за сегодня. Попробуйте завтра." : "Слишком много вопросов за сегодня. Попробуйте завтра.",
    };
  }
  bucket[kind] += 1;
  buckets.set(key, bucket);
  return { ok: true as const };
}

export function resetVisitorBudgets() {
  buckets.clear();
}

function hashKey(value: string) {
  return createHash("sha256").update(`visitor:${value}`).digest("hex").slice(0, 24);
}
