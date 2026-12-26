import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { chats, leads } from "@/lib/db/schema";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { recordUsage } from "@/lib/llm/usage";

export async function deliverLead(input: {
  sessionId: string;
  toolCallId: string;
  externalChatId: string;
  requestId: string;
  name: string;
  contact: string;
  summary: string;
}) {
  const env = getEnv();
  const db = getDb();
  const [chat] = await db
    .select({ id: chats.id })
    .from(chats)
    .where(and(eq(chats.sessionId, input.sessionId), eq(chats.externalId, input.externalChatId)));

  const operationKey = createHash("sha256")
    .update(JSON.stringify([input.sessionId, input.externalChatId, input.toolCallId]))
    .digest("hex");
  const [reservation] = await db
    .insert(leads)
    .values({
      chatId: chat?.id,
      name: input.name,
      contact: input.contact,
      summary: input.summary,
      operationKey,
      webhookStatus: "pending",
    })
    .onConflictDoNothing({ target: leads.operationKey })
    .returning({ id: leads.id });
  if (!reservation) {
    const [existing] = await db.select().from(leads).where(eq(leads.operationKey, operationKey));
    return { webhookStatus: existing.webhookStatus };
  }
  let webhookStatus = "unknown";
  const started = Date.now();
  try {
    const response = await fetch(env.LEAD_WEBHOOK_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "Idempotency-Key": operationKey },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        name: input.name,
        contact: input.contact,
        summary: input.summary,
        source: "document-assistant",
      }),
    });
    webhookStatus = response.ok ? "sent" : response.status >= 500 ? "unknown" : "failed";
  } catch {
    logger.warn({ requestId: input.requestId }, "lead delivery unconfirmed");
  }
  await db.update(leads).set({ webhookStatus }).where(eq(leads.id, reservation.id));
  await recordUsage({
    sessionId: input.sessionId,
    kind: "tool",
    provider: "webhook",
    model: "create_lead",
    inputTokens: 0,
    outputTokens: 0,
    latencyMs: Date.now() - started,
    requestId: input.requestId,
  }).catch(() => logger.error({ requestId: input.requestId }, "lead usage not recorded"));
  return { webhookStatus };
}
