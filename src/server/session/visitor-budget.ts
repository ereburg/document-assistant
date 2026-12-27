import "server-only";

import { createHash } from "node:crypto";

const limits = { chat: 80, upload: 8, lead: 20, probe: 8 } as const;
type Kind = keyof typeof limits;
type Bucket = { day: string; chat: number; upload: number; lead: number; probe: number; spent: number };

const buckets = new Map<string, Bucket>();

export function visitorAddressKey(headers: { get(name: string): string | null }) {
  const forwarded = headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .at(-1);
  const address = forwarded || headers.get("x-real-ip")?.trim() || "unknown";
  return hashKey(address);
}

function moscowDay(now: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow" }).format(now);
}

function bucketFor(key: string, now: Date) {
  const day = moscowDay(now);
  const current = buckets.get(key);
  const bucket =
    current && current.day === day ? current : { day, chat: 0, upload: 0, lead: 0, probe: 0, spent: 0 };
  buckets.set(key, bucket);
  return bucket;
}

export function assertVisitorSpend(key: string, limit: number, now = new Date()) {
  const bucket = bucketFor(key, now);
  if (bucket.spent >= limit) {
    return {
      ok: false as const,
      message: `Дневной лимит расходов исчерпан: ${bucket.spent.toFixed(2)} ₽ из ${limit.toFixed(2)} ₽. Лимит считается по календарному дню Europe/Moscow.`,
    };
  }
  return { ok: true as const };
}

export function addVisitorSpend(key: string, amount: number, now = new Date()) {
  const bucket = bucketFor(key, now);
  bucket.spent += amount;
}

export function takeVisitorBudget(key: string, kind: Kind, now = new Date()) {
  const bucket = bucketFor(key, now);
  if (bucket[kind] >= limits[kind]) {
    return {
      ok: false as const,
      message:
        kind === "upload"
          ? "Слишком много загрузок за сегодня. Попробуйте завтра."
          : kind === "lead"
            ? "Слишком много заявок за сегодня. Попробуйте завтра."
            : kind === "probe"
              ? "Слишком много проверок подключения за сегодня. Попробуйте завтра."
              : "Слишком много вопросов за сегодня. Попробуйте завтра.",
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
