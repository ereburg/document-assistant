import { createHash } from "node:crypto";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  tool,
  toUIMessageStream,
  type ToolSet,
  type UIMessage,
} from "ai";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { deliverLead } from "@/lib/leads";
import { costRub } from "@/lib/llm/pricing";
import { resolveChatModel } from "@/lib/llm/providers";
import { assertWithinDailyLimit, DailyLimitError, recordUsage } from "@/lib/llm/usage";
import { logger } from "@/lib/logger";
import { isSuspicious } from "@/lib/rag/guard";
import { persistChat } from "@/lib/rag/persist";
import { buildSystemPrompt } from "@/lib/rag/prompt";
import { latestUserText } from "@/lib/rag/question";
import { retrieve } from "@/lib/rag/retrieve";
import { NO_ANSWER, type ChatMetadata, type ChatUIMessage, type CitationSource } from "@/lib/rag/types";
import { currentRequestId, withRequest } from "@/lib/request-context";
import { getSessionId } from "@/lib/session";

function approvalSecret() {
  const env = getEnv();
  return env.TOOL_APPROVAL_SECRET ?? createHash("sha256").update(env.DATABASE_URL).digest("hex");
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function plain(message: string, status: number) {
  return new Response(message, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
}

export async function POST(request: Request) {
  return withRequest(request, async () => {
    const requestId = currentRequestId() ?? crypto.randomUUID();
    let payload: { id?: unknown; messages?: UIMessage[]; provider?: unknown };
    try {
      payload = (await request.json()) as typeof payload;
    } catch {
      return plain("Некорректный запрос", 400);
    }
    if (typeof payload.id !== "string" || payload.id.length === 0 || payload.id.length > 200 || !Array.isArray(payload.messages)) {
      return plain("Некорректный запрос", 400);
    }

    const question = latestUserText(payload.messages);
    if (!question) return plain("Напишите вопрос", 400);
    const sessionId = await getSessionId();
    try {
      await assertWithinDailyLimit(sessionId);
    } catch (error) {
      if (error instanceof DailyLimitError) return plain(error.message, 429);
      throw error;
    }

    let sources: CitationSource[] = [];
    let retrievalMs = 0;
    try {
      const found = await retrieve(question, sessionId);
      sources = found.sources;
      retrievalMs = found.latencyMs;
      await recordUsage({
        sessionId,
        kind: "embed",
        provider: found.provider,
        model: found.model,
        inputTokens: found.embeddingTokens,
        outputTokens: 0,
        latencyMs: found.latencyMs,
        requestId,
      });
    } catch (error) {
      logger.error({ err: error, requestId }, "retrieval failed");
      const message = error instanceof Error ? error.message : "Не удалось выполнить поиск";
      return plain(message, 503);
    }

    let chatModel: ReturnType<typeof resolveChatModel> | null = null;
    if (sources.length > 0) {
      try {
        chatModel = resolveChatModel(typeof payload.provider === "string" ? payload.provider : null);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Провайдер не настроен";
        return plain(message, 503);
      }
    }

    const started = Date.now();
    const messages = payload.messages as ChatUIMessage[];
    const modelForLog = chatModel;
    logger.info(
      {
        requestId,
        provider: chatModel?.providerId ?? "none",
        chunks: sources.length,
        chunkIds: sources.map((source) => source.chunkId),
        retrievalMs,
        mode: "hybrid",
      },
      "chat retrieval",
    );

    const stream = createUIMessageStream<ChatUIMessage>({
      originalMessages: messages,
      onError: (error) => {
        logger.error({ err: error, requestId }, "chat stream failed");
        return "Не удалось получить ответ. Проверьте ключ провайдера и попробуйте ещё раз.";
      },
      execute: async ({ writer }) => {
        writer.write({ type: "data-citations", data: sources });
        if (!chatModel || sources.length === 0) {
          const metadata: ChatMetadata = { retrievalMs, aborted: false };
          writer.write({ type: "start", messageMetadata: metadata });
          writer.write({ type: "text-start", id: "answer" });
          writer.write({ type: "text-delta", id: "answer", delta: NO_ANSWER });
          writer.write({ type: "text-end", id: "answer" });
          writer.write({ type: "finish", messageMetadata: metadata });
          return;
        }

        const tools = chatModel.supportsTools
          ? {
              create_lead: tool({
                description:
                  "Оформить заявку: имя, контакт и суть обращения. Вызывай, когда пользователь хочет записаться или оставить заявку. Заявка уходит только после подтверждения пользователя.",
                inputSchema: z.object({
                  name: z.string().min(1).describe("Имя"),
                  contact: z.string().min(3).describe("Телефон или почта"),
                  summary: z.string().min(1).describe("Суть запроса"),
                }),
                execute: async (input) =>
                  deliverLead({
                    ...input,
                    sessionId,
                    externalChatId: payload.id as string,
                    requestId,
                  }),
              }),
            }
          : undefined;
        const result = streamText({
          model: chatModel.model,
          system: buildSystemPrompt(sources, isSuspicious(question)),
          messages: await convertToModelMessages(messages),
          abortSignal: request.signal,
          tools,
          toolApproval: tools ? { create_lead: "user-approval" } : undefined,
          experimental_toolApprovalSecret: approvalSecret(),
          stopWhen: isStepCount(4),
        });
        writer.merge(
          toUIMessageStream<ToolSet, ChatUIMessage>({
            stream: result.stream,
            sendReasoning: false,
            messageMetadata: ({ part }) => {
              if (part.type !== "finish") return undefined;
              const inputTokens = part.totalUsage.inputTokens ?? 0;
              const outputTokens = part.totalUsage.outputTokens ?? 0;
              return {
                provider: chatModel.providerId,
                model: chatModel.modelId,
                inputTokens,
                outputTokens,
                costRub: costRub({ kind: "chat", provider: chatModel.providerId, inputTokens, outputTokens }),
                latencyMs: Date.now() - started,
                retrievalMs,
                usageMissing: !chatModel.supportsUsage && inputTokens === 0 && outputTokens === 0,
                toolsUnavailable: !chatModel.supportsTools,
              } satisfies ChatMetadata;
            },
          }),
        );
      },
      onEnd: async ({ messages: finalMessages, isAborted }) => {
        try {
          const assistant = [...finalMessages].reverse().find((message) => message.role === "assistant");
          const inputTokens = assistant?.metadata?.inputTokens ?? 0;
          const outputTokens = assistant?.metadata?.outputTokens ?? 0;
          if (modelForLog && (inputTokens > 0 || outputTokens > 0 || isAborted)) {
            await recordUsage({
              sessionId,
              kind: "chat",
              provider: modelForLog.providerId,
              model: modelForLog.modelId,
              inputTokens,
              outputTokens,
              latencyMs: Date.now() - started,
              requestId,
            });
          }
          await persistChat({
            externalId: payload.id as string,
            sessionId,
            title: question,
            history: finalMessages,
            sources,
          });
          logger.info(
            {
              requestId,
              provider: modelForLog?.providerId ?? "none",
              retrievalMs,
              latencyMs: Date.now() - started,
              chunks: sources.length,
              inputTokens,
              outputTokens,
              aborted: isAborted,
            },
            "chat finished",
          );
        } catch (error) {
          logger.error({ err: error, requestId }, "failed to persist chat");
        }
      },
    });

    return createUIMessageStreamResponse({ stream });
  });
}
