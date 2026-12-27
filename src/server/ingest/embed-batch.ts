import "server-only";
import { logger } from "@/server/observability/logger";
import { reserveEmbedding, settleEmbedding, recordUsage } from "@/server/llm/usage";
import type { EmbeddingProvider } from "./embed";
export async function embedBatch(
  embedder: EmbeddingProvider,
  texts: string[],
  userId: string,
  requestId: string,
) {
  const started = Date.now();
  const reservation =
    embedder.id === "openai-compatible"
      ? await reserveEmbedding(
          userId,
          embedder.model,
          texts.reduce((n, t) => n + Buffer.byteLength(t), 0),
          requestId,
        )
      : null;
  const embedded = await embedder.embedDocuments(texts);
  if (reservation) {
    if (embedded.degraded || embedded.tokens > 0)
      await settleEmbedding(reservation, embedded.tokens, Date.now() - started);
  } else
    await recordUsage({
      userId,
      kind: "embed",
      provider: embedder.id,
      model: embedder.model,
      inputTokens: embedded.tokens,
      outputTokens: 0,
      latencyMs: Date.now() - started,
      requestId,
    }).catch(() => logger.error({ requestId }, "embedding usage not recorded"));
  return embedded;
}
