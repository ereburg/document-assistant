import "server-only";

import { and, eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { chats, leads } from "@/server/db/schema";
import { getEnv } from "@/server/config/env";
import { logger } from "@/server/observability/logger";
import { safeErrorFields } from "@/server/observability/safe-error";
import { recordUsage } from "@/server/llm/usage";
import { signLeadBody } from "./lead-signature";

export async function deliverLead(input: {
  userId: string;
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
    .where(and(eq(chats.userId, input.userId), eq(chats.externalId, input.externalChatId)));

  let webhookStatus = "stored";
  const webhookUrl = env.LEAD_WEBHOOK_URL;
  if (webhookUrl) {
    try {
      const body = JSON.stringify({
        name: input.name,
        contact: input.contact,
        summary: input.summary,
        source: "document-assistant",
      });
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: { "content-type": "application/json", "x-lead-signature": signLeadBody(body) },
        body,
      });
      webhookStatus = response.ok ? "sent" : `failed:${response.status}`;
    } catch (error) {
      logger.error(safeErrorFields(error), "lead webhook failed");
      webhookStatus = "failed:network";
    }
  }

  await db.insert(leads).values({
    userId: input.userId,
    chatId: chat?.id,
    name: input.name,
    contact: input.contact,
    summary: input.summary,
    webhookStatus,
  });
  await recordUsage({
    userId: input.userId,
    kind: "tool",
    provider: "webhook",
    model: "create_lead",
    inputTokens: 0,
    outputTokens: 0,
    latencyMs: 0,
    requestId: input.requestId,
  });
  return { webhookStatus };
}
