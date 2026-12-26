import type { ChatModel } from "@/lib/llm/providers";
import { recordUsage } from "@/lib/llm/usage";
import { logger } from "@/lib/logger";
import { persistChat } from "@/lib/rag/persist";
import { retrieve } from "@/lib/rag/retrieve";
import type { ChatUIMessage, CitationSource } from "@/lib/rag/types";

export type TurnContext = {
  sessionId: string;
  requestId: string;
  externalId: string;
  question: string;
  documentIds?: string[];
  previousId: string | null;
};

export async function searchForTurn({ question, sessionId, requestId, documentIds }: TurnContext) {
  const found = await retrieve(question, sessionId, "hybrid", documentIds);
  await recordUsage({
    sessionId,
    requestId,
    kind: "embed",
    provider: found.provider,
    model: found.model,
    inputTokens: found.embeddingTokens,
    outputTokens: 0,
    latencyMs: found.latencyMs,
  }).catch(() => logger.error({ requestId }, "search usage not recorded"));
  logger.info(
    { requestId, mode: found.mode, chunks: found.sources.length, retrievalMs: found.latencyMs },
    "chat retrieval",
  );
  return found;
}

export type AnswerContext = TurnContext & {
  sources: CitationSource[];
  retrievalMs: number;
  chatModel: ChatModel | null;
  started: number;
};

export async function finishTurn(context: AnswerContext, history: ChatUIMessage[], aborted: boolean) {
  const { sessionId, requestId, chatModel, started, externalId, question, sources } = context;
  const assistant = history.at(-1);
  if (!assistant || assistant.role !== "assistant") return;
  const { inputTokens = 0, outputTokens = 0 } = assistant.metadata ?? {};
  const latencyMs = Date.now() - started;
  if (aborted) assistant.metadata = { ...assistant.metadata, aborted: true };
  if (chatModel && (inputTokens || outputTokens || aborted)) {
    await recordUsage({
      sessionId,
      requestId,
      kind: "chat",
      provider: chatModel.providerId,
      model: chatModel.modelId,
      inputTokens,
      outputTokens,
      latencyMs,
    }).catch(() => logger.error({ requestId }, "chat usage not recorded"));
  }
  await persistChat({
    externalId,
    sessionId,
    previousId: context.previousId,
    title: question,
    history,
    sources,
  });
  logger.info({ requestId, inputTokens, outputTokens, latencyMs, aborted }, "chat finished");
}
