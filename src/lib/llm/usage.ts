import { usageLogs } from "@/lib/db/schema";
import { getDb } from "@/lib/db/client";

export type UsageKind = "chat" | "embed" | "tool";

export async function recordUsage(entry: {
  sessionId: string;
  kind: UsageKind;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costRub: number;
  latencyMs: number;
  requestId: string;
}) {
  await getDb().insert(usageLogs).values(entry);
}
