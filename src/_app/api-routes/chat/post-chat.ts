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
import { llmSettingsSchema, type LlmSettings } from "@/entities/llm-provider/model/settings";
import { ensureDatabase } from "@/server/db/bootstrap";
import { BodyTooLargeError, readBodyLimited } from "@/server/http/read-body";
import { getEnv } from "@/server/config/env";
import { deliverLead } from "@/server/leads/deliver-lead";
import { createDemoModel } from "@/server/llm/demo-model";
import { costRub } from "@/server/llm/pricing";
import { resolveChatModel } from "@/server/llm/providers";
import { assertWithinDailyLimit, DailyLimitError, recordUsage } from "@/server/llm/usage";
import { logger } from "@/server/observability/logger";
import { safeErrorFields } from "@/server/observability/safe-error";
import { humanizeServerError } from "@/server/observability/humanize";
import { isSuspicious } from "@/server/rag/guard";
import { persistChat } from "@/server/rag/persist";
import { buildSystemPrompt } from "@/server/rag/prompt";
import { chatTooLarge, questionTooLong } from "@/server/rag/limits";
import { latestUserText } from "@/server/rag/question";
import { retrieve } from "@/server/rag/retrieve";
import { NO_ANSWER, type ChatMetadata, type ChatUIMessage } from "@/server/rag/types";
import { currentRequestId, withRequest } from "@/server/observability/request-context";
import { addVisitorSpend, assertVisitorSpend, takeVisitorBudget, visitorAddressKey } from "@/server/session/visitor-budget";
import { jsonError } from "../lib/json-error";
import { requireApiUser } from "../lib/require-api-user";

function approvalSecret() {
  const env = getEnv();
  return env.TOOL_APPROVAL_SECRET ?? createHash("sha256").update(env.DATABASE_URL).digest("hex");
}

export async function POST(request: Request) {
  return withRequest(request, async () => {
    await ensureDatabase();
    const requestId = currentRequestId() ?? crypto.randomUUID();
    let aborted = false;
    request.signal.addEventListener("abort", () => {
      aborted = true;
    });

    let payload: { id?: unknown; messages?: UIMessage[]; provider?: unknown; documentId?: unknown; credentials?: unknown };
    try {
      const raw = await readBodyLimited(request, 200_000);
      payload = JSON.parse(new TextDecoder().decode(raw)) as typeof payload;
    } catch (error) {
      if (error instanceof BodyTooLargeError) return jsonError(413, "payload_too_large", "Слишком длинный запрос.");
      return jsonError(400, "bad_request", "Некорректный запрос");
    }
    if (typeof payload.id !== "string" || payload.id.length === 0 || payload.id.length > 200 || !Array.isArray(payload.messages)) {
      return jsonError(400, "bad_request", "Некорректный запрос");
    }
    const history = chatTooLarge(payload.messages);
    if (history) return jsonError(400, "bad_request", history);
    const documentId = typeof payload.documentId === "string" && z.string().uuid().safeParse(payload.documentId).success ? payload.documentId : null;
    let credentials: LlmSettings | null = null;
    if (payload.credentials !== undefined) {
      const parsedCredentials = llmSettingsSchema.safeParse(payload.credentials);
      if (!parsedCredentials.success) return jsonError(400, "bad_credentials", "Проверьте поля подключения");
      credentials = parsedCredentials.data;
    }

    const question = latestUserText(payload.messages);
    if (!question) return jsonError(400, "empty_question", "Напишите вопрос");
    const longQuestion = questionTooLong(question);
    if (longQuestion) return jsonError(400, "bad_request", longQuestion);
    const auth = await requireApiUser(request);
    if (auth.response) return auth.response;
    const userId = auth.user.id;
    const visitorKey = visitorAddressKey(request.headers);
    const budget = takeVisitorBudget(visitorKey, "chat");
    if (!budget.ok) return jsonError(429, "rate_limit", budget.message);
    const spend = assertVisitorSpend(visitorKey, getEnv().DAILY_LIMIT_RUB);
    if (!spend.ok) return jsonError(429, "daily_limit", spend.message);
    const charge = async (entry: Parameters<typeof recordUsage>[0]) => {
      const price = await recordUsage(entry);
      addVisitorSpend(visitorKey, price);
      return price;
    };
    try {
      await assertWithinDailyLimit(userId);
    } catch (error) {
      if (error instanceof DailyLimitError) return jsonError(429, "daily_limit", error.message);
      throw error;
    }

    let sources: Awaited<ReturnType<typeof retrieve>>["sources"] = [];
    let retrievalMs = 0;
    try {
      const found = await retrieve(question, userId, "hybrid", documentId);
      sources = found.sources;
      retrievalMs = found.latencyMs;
      await charge({
        userId,
        kind: "embed",
        provider: found.provider,
        model: found.model,
        inputTokens: found.embeddingTokens,
        outputTokens: 0,
        latencyMs: found.latencyMs,
        requestId,
      });
    } catch (error) {
      logger.error({ ...safeErrorFields(error), requestId }, "retrieval failed");
      return jsonError(503, "retrieval_failed", humanizeServerError(error, "Не удалось выполнить поиск по документам."));
    }

    let chatModel: ReturnType<typeof resolveChatModel> | null = null;
    if (sources.length > 0) {
      try {
        chatModel = resolveChatModel(typeof payload.provider === "string" ? payload.provider : null, credentials);
        if (chatModel.providerId === "demo") chatModel = { ...chatModel, model: createDemoModel(sources) };
      } catch (error) {
        return jsonError(503, "provider_unavailable", humanizeServerError(error, "Провайдер не настроен. Выберите «Демо»."));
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
        logger.error({ ...safeErrorFields(error), requestId }, "chat stream failed");
        return "Не удалось получить ответ. Модель недоступна.";
      },
      execute: async ({ writer }) => {
        writer.write({ type: "data-citations", data: sources });
        if (!chatModel?.model || sources.length === 0) {
          const metadata: ChatMetadata = { retrievalMs, aborted: false, provider: "none", model: "none" };
          writer.write({ type: "start", messageMetadata: metadata });
          writer.write({ type: "text-start", id: "answer" });
          writer.write({ type: "text-delta", id: "answer", delta: NO_ANSWER });
          writer.write({ type: "text-end", id: "answer" });
          writer.write({ type: "finish", messageMetadata: metadata });
          return;
        }

        const activeModel = chatModel;
        const model = activeModel.model;
        if (!model) return;
        const tools = activeModel.supportsTools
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
                    userId,
                    externalChatId: payload.id as string,
                    requestId,
                  }),
              }),
            }
          : undefined;
        const result = streamText({
          model,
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
                provider: activeModel.providerId,
                model: activeModel.modelId,
                inputTokens,
                outputTokens,
                costRub: costRub({ kind: "chat", provider: activeModel.providerId, inputTokens, outputTokens }),
                latencyMs: Date.now() - started,
                retrievalMs,
                aborted: aborted || request.signal.aborted,
                usageMissing: !activeModel.supportsUsage && inputTokens === 0 && outputTokens === 0,
                toolsUnavailable: !activeModel.supportsTools,
              } satisfies ChatMetadata;
            },
          }),
        );
      },
      onEnd: async ({ messages: finalMessages, isAborted }) => {
        const wasAborted = Boolean(isAborted) || aborted || request.signal.aborted;
        try {
          const assistant = [...finalMessages].reverse().find((message) => message.role === "assistant");
          const inputTokens = assistant?.metadata?.inputTokens ?? 0;
          const outputTokens = assistant?.metadata?.outputTokens ?? 0;
          if (modelForLog && (inputTokens > 0 || outputTokens > 0 || wasAborted)) {
            await charge({
              userId,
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
            userId,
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
              aborted: wasAborted,
            },
            "chat finished",
          );
        } catch (error) {
          logger.error({ ...safeErrorFields(error), requestId }, "failed to persist chat");
        }
      },
    });

    return createUIMessageStreamResponse({ stream });
  });
}
