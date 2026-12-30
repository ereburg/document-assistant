import { saveFailure } from "@/entities/chat-message";
import { demoPolicy } from "@/server/config/demo-mode";
import { createHash } from "node:crypto";
import {
  consumeStream,
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  tool,
  toUIMessageStream,
  type ToolSet,
  type UIMessage,
  type UIMessageChunk,
} from "ai";
import { z } from "zod";
import { BodyTooLargeError, readBodyLimited } from "@/server/http/read-body";
import { getEnv } from "@/server/config/env";
import { deliverLead } from "@/server/leads/deliver-lead";
import { createDemoModel } from "@/server/llm/demo-model";
import { costRub } from "@/server/llm/pricing";
import { DemoReadonlyError } from "@/server/byok/store";
import { resolveChatModel } from "@/server/llm/providers";
import { sanitizeUpstreamError } from "@/server/llm/sanitize-error";
import { recordUsage } from "@/server/llm/usage";
import { logger } from "@/server/observability/logger";
import { safeErrorFields } from "@/server/observability/safe-error";
import { isSuspicious } from "@/server/rag/guard";
import { turnSchema, chatTooLarge, questionTooLong } from "@/entities/chat-message";
import { applyTurn } from "@/server/rag/turn";
import { ChatConflict, loadChat, persistChat } from "@/server/rag/persist";
import { buildSystemPrompt } from "@/server/rag/prompt";
import { latestUserText } from "@/server/rag/question";
import { firstQuestion } from "@/shared/config/first-question";
import { retrieve, retrieveForChat, selectedSpace, type RetrievalResult } from "@/server/rag/retrieve";
import { NO_ANSWER, type ChatMetadata, type ChatUIMessage } from "@/server/rag/types";
import { currentRequestId } from "@/server/observability/request-context";
import { isPlatformProfile } from "@/server/llm/profiles";
import { questionQuota, reserveQuestion } from "@/server/rate-limit/question-quota";
import { platformAvailability, takeActorRateLimit } from "@/server/rate-limit/pg-rate-limit";
import { jsonError, rateLimitedError } from "../lib/json-error";
import { withApiUser } from "../lib/require-api-user";

function approvalSecret() {
  const env = getEnv();
  return env.TOOL_APPROVAL_SECRET ?? createHash("sha256").update(env.DATABASE_URL).digest("hex");
}

export const POST = withApiUser(async (request, user) => {
  const owner = request.headers.get("x-workspace-owner");
  if (owner !== null && owner !== user.id)
    return jsonError(403, "workspace_changed", "Сессия изменилась. Откройте чат заново.");
  const requestId = currentRequestId() ?? crypto.randomUUID();
  let aborted = false;
  request.signal.addEventListener("abort", () => {
    aborted = true;
  });

  let payload: {
    id?: unknown;
    turn?: unknown;
    previousId?: unknown;
    messages?: UIMessage[];
    profileId?: unknown;
    provider?: unknown;
    documentId?: unknown;
    credentials?: unknown;
  };
  try {
    const raw = await readBodyLimited(request, 200_000);
    payload = JSON.parse(new TextDecoder().decode(raw)) as typeof payload;
  } catch (error) {
    if (error instanceof BodyTooLargeError)
      return jsonError(413, "payload_too_large", "Слишком длинный запрос.");
    return jsonError(400, "bad_request", "Некорректный запрос");
  }
  if (
    !payload ||
    typeof payload.id !== "string" ||
    !payload.id ||
    payload.id.length > 200 ||
    payload.credentials !== undefined ||
    "apiKey" in payload ||
    "authorization" in payload
  )
    return jsonError(400, "bad_request", "Некорректный запрос");
  const externalId = payload.id;
  // Earlier clients can start a chat with one plain question only.
  const initial = payload.messages?.length === 1 ? payload.messages[0] : null;
  const parsed = turnSchema.safeParse(
    payload.turn
      ? payload
      : initial?.role === "user" && initial.parts?.length === 1 && initial.parts[0]?.type === "text"
        ? {
            id: externalId,
            previousId: null,
            turn: {
              type: "question",
              id: initial.id ?? crypto.randomUUID(),
              text: initial.parts[0].text,
              documentIds: payload.documentId ? [payload.documentId] : undefined,
            },
          }
        : null,
  );
  if (!parsed.success) return jsonError(400, "bad_request", "Некорректный запрос");
  const { previousId, turn } = parsed.data;
  const stored = await loadChat(user.id, externalId);
  if (previousId && !stored) return jsonError(409, "conflict", "Обновите диалог");
  // Never send an earlier, potentially mixed conversation to a different collection.
  const prior = stored?.messages.findLast((m) => m.role === "user")?.metadata;
  const previousSpace = stored?.chat.space;
  if (
    previousSpace === "legacy" ||
    (previousSpace && turn.type === "question" && turn.space && turn.space !== previousSpace)
  ) {
    return jsonError(409, "space_changed", "Для другого раздела начните новый диалог.");
  }
  // Older clients sent document IDs without a space. Infer it only from a complete, visible selection.
  const requestedSpace = previousSpace ?? (turn.type === "question" ? turn.space : undefined);
  const ids = turn.type === "question" ? turn.documentIds : prior?.documentIds;
  const space = ids
    ? await selectedSpace(user.id, ids)
    : (requestedSpace ?? (user.isDemo ? "examples" : "personal"));
  if (!space || (requestedSpace && requestedSpace !== space))
    return jsonError(
      400,
      "selection_unavailable",
      "Выбранные файлы недоступны в этом разделе. Выберите документы заново.",
    );
  const scope = { space, ids };
  try {
    payload.messages = applyTurn(stored?.messages ?? [], parsed.data);
  } catch (error) {
    if (error instanceof ChatConflict)
      return jsonError(409, "conflict", "Диалог изменился. Обновите страницу.");
    throw error;
  }
  const history = chatTooLarge(payload.messages);
  if (history) return jsonError(400, "bad_request", history);
  const question = latestUserText(payload.messages);
  if (!question) return jsonError(400, "empty_question", "Напишите вопрос");
  const longQuestion = questionTooLong(question);
  if (longQuestion) return jsonError(400, "bad_request", longQuestion);
  const userId = user.id;
  const requestedProfile =
    typeof payload.profileId === "string"
      ? payload.profileId
      : typeof payload.provider === "string"
        ? payload.provider
        : null;

  if (requestedProfile?.startsWith("byok:") && !demoPolicy().personalKeys)
    return jsonError(403, "keys_disabled", "Личные ключи отключены.");
  const limited = await takeActorRateLimit(
    request.headers,
    userId,
    requestedProfile?.startsWith("byok:") ? "chat_byok" : "chat",
  );
  if (!limited.ok) return rateLimitedError(limited.retryAfterSeconds, limited.message);
  let resolvedModel: Awaited<ReturnType<typeof resolveChatModel>> | null = null;
  try {
    resolvedModel = await resolveChatModel(requestedProfile, userId, user.isDemo);
  } catch (error) {
    if (error instanceof DemoReadonlyError)
      return jsonError(403, "demo_readonly", "Демо-аккаунт не может использовать свои ключи.");
    const sanitized = sanitizeUpstreamError(error);
    logger.error({ ...safeErrorFields(error), requestId, code: sanitized.code }, "chat model resolve failed");
    return jsonError(sanitized.status, sanitized.code, sanitized.message);
  }

  const platformQuestion = turn.type === "question" && isPlatformProfile(resolvedModel.profileId);
  if (platformQuestion) {
    const status = await platformAvailability();
    if (status === "daily_limit" || status === "minute_limit") {
      const window = status === "daily_limit" ? 86400 : 60;
      return jsonError(429, "platform_" + status, "Общий лимит ИИ исчерпан. Доступен режим «Демо».", {
        "Retry-After": String(window - (Math.floor(Date.now() / 1000) % window)),
      });
    }
  }
  const settle = platformQuestion ? await reserveQuestion(userId) : null;
  if (platformQuestion && !settle) {
    const quota = await questionQuota(userId);
    const retry = quota.pending
      ? 5
      : Math.max(1, Math.ceil((Date.parse(quota.resetsAt) - Date.now()) / 1000));
    return jsonError(
      429,
      quota.pending ? "questions_pending" : "question_limit",
      quota.pending
        ? "Дождитесь завершения предыдущих ответов."
        : "Вопросы к ИИ на сегодня закончились. Доступен режим «Демо».",
      { "Retry-After": String(retry) },
    );
  }
  let failed = false;
  let completed = false;
  let sources: RetrievalResult["sources"] = [];
  let retrievalMs = 0;
  let retrievalMode: RetrievalResult["mode"];
  let modelForLog: Awaited<ReturnType<typeof resolveChatModel>> | null = null;
  const started = Date.now();
  const messages = payload.messages as ChatUIMessage[];

  let firstTokenMs: number | undefined;
  let saveFailed = false;
  const stream = createUIMessageStream<ChatUIMessage>({
    originalMessages: messages,
    onError: (error) => {
      failed = true;
      const sanitized = sanitizeUpstreamError(error);
      logger.error({ ...safeErrorFields(error), requestId, code: sanitized.code }, "chat stream failed");
      return sanitized.message;
    },
    execute: async ({ writer }) => {
      try {
        // The guided first answer must work even when the configured embedder is remote.
        const firstExample =
          resolvedModel?.profileId === "demo" &&
          space === "examples" &&
          !stored &&
          !scope.ids &&
          question === firstQuestion;
        const found = firstExample
          ? await retrieve(question, userId, "fts-fallback", scope, requestId)
          : await retrieveForChat(payload.messages as UIMessage[], userId, scope, requestId);
        sources = found.sources;
        retrievalMs = found.latencyMs;
        retrievalMode = found.mode;
        try {
          if (!found.accounted)
            await recordUsage({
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
          logger.warn({ ...safeErrorFields(error), requestId }, "embedding usage was not recorded");
        }
      } catch (error) {
        logger.error({ ...safeErrorFields(error), requestId }, "retrieval failed");
        throw new Error("Не удалось выполнить поиск по документам.");
      }

      let chatModel = resolvedModel;
      if (sources.length > 0 && chatModel?.profileId === "demo") {
        chatModel = { ...chatModel, model: createDemoModel(sources) };
      }
      modelForLog = sources.length === 0 ? null : chatModel;
      logger.info(
        {
          requestId,
          profileId: chatModel?.profileId ?? "none",
          chunks: sources.length,
          chunkIds: sources.map((source) => source.chunkId),
          retrievalMs,
          mode: retrievalMode,
        },
        "chat retrieval",
      );

      writer.write({ type: "data-citations", data: sources });
      if (!chatModel?.model || sources.length === 0) {
        const metadata: ChatMetadata = {
          retrievalMs,
          aborted: false,
          profileId: "none",
          profileLabel: "none",
          isFree: true,
          provider: "none",
          model: "none",
        };
        writer.write({ type: "start", messageMetadata: metadata });
        writer.write({ type: "text-start", id: "answer" });
        const delta =
          retrievalMode === "context" && !sources.length
            ? "Не нашёл предыдущую цитату в выбранных документах. Задайте вопрос целиком или выберите исходный документ."
            : NO_ANSWER;
        writer.write({ type: "text-delta", id: "answer", delta });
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
              execute: async (input, { toolCallId }) =>
                deliverLead({
                  ...input,
                  operationKey: JSON.stringify([userId, externalId, toolCallId]),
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
        abortSignal: AbortSignal.any([request.signal, AbortSignal.timeout(180_000)]),
        maxRetries: 0,
        // Override the SDK default console logger, which can include request data.
        onError: () => {
          failed = true;
        },
        tools,
        toolApproval: tools ? { create_lead: "user-approval" } : undefined,
        experimental_toolApprovalSecret: approvalSecret(),
        stopWhen: isStepCount(4),
      });
      writer.merge(
        toUIMessageStream<ToolSet, ChatUIMessage>({
          stream: result.stream,
          sendReasoning: false,
          onError: (error) => {
            failed = true;
            const sanitized = sanitizeUpstreamError(error);
            logger.error(
              { ...safeErrorFields(error), requestId, code: sanitized.code },
              "chat stream failed",
            );
            return sanitized.message;
          },
          messageMetadata: ({ part }) => {
            if (part.type === "text-delta") firstTokenMs ??= Date.now() - started;
            if (part.type !== "finish") return undefined;
            completed = part.finishReason !== "error" && part.finishReason !== "content-filter";
            const inputTokens = part.totalUsage.inputTokens ?? 0;
            const outputTokens = part.totalUsage.outputTokens ?? 0;
            return {
              profileId: activeModel.profileId,
              profileLabel: activeModel.profileLabel,
              isFree: activeModel.isFree,
              provider: activeModel.profileId,
              model: activeModel.profileId,
              inputTokens,
              outputTokens,
              costRub: costRub({ kind: "chat", provider: activeModel.providerId, inputTokens, outputTokens }),
              latencyMs: Date.now() - started,
              retrievalMs,
              aborted: aborted || request.signal.aborted,
              firstTokenMs,
              usageMissing: inputTokens === 0 && outputTokens === 0,
              toolsUnavailable: !activeModel.supportsTools,
            } satisfies ChatMetadata;
          },
        }),
      );
    },
    onEnd: async ({ messages: finalMessages, isAborted }) => {
      const wasAborted = Boolean(isAborted) || aborted || request.signal.aborted;
      const reply = finalMessages.at(-1);
      const answered =
        reply?.role === "assistant" &&
        reply.parts.some((p) => (p.type === "text" && p.text.trim()) || p.type === "tool-create_lead");
      if (settle) {
        try {
          await settle(completed && answered && !wasAborted && !failed);
        } catch (error) {
          logger.error({ ...safeErrorFields(error), requestId }, "question quota settlement failed");
        }
      }
      try {
        const last = finalMessages.at(-1);
        const assistant = last?.role === "assistant" ? last : undefined;
        if (wasAborted && assistant) assistant.metadata = { ...assistant.metadata, aborted: true };
        const inputTokens = assistant?.metadata?.inputTokens ?? 0;
        const outputTokens = assistant?.metadata?.outputTokens ?? 0;
        if (modelForLog && (inputTokens > 0 || outputTokens > 0 || wasAborted)) {
          const usageId = crypto.randomUUID();
          const entry = {
            userId,
            kind: "chat" as const,
            provider: modelForLog.profileId,
            model: modelForLog.profileId,
            inputTokens,
            outputTokens,
            latencyMs: Date.now() - started,
            requestId,
          };
          try {
            await recordUsage(entry, usageId);
          } catch (error) {
            logger.warn({ ...safeErrorFields(error), requestId }, "retrying chat usage");
            await recordUsage(entry, usageId).catch((retryError: unknown) =>
              logger.error({ ...safeErrorFields(retryError), requestId }, "chat usage was not recorded"),
            );
          }
        }
        await persistChat({
          space,
          externalId: payload.id as string,
          userId,
          title: question,
          previousId,
          history: finalMessages,
          sources,
        });
        logger.info(
          {
            requestId,
            profileId: modelForLog?.profileId ?? "none",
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
        saveFailed = true;
        logger.error({ ...safeErrorFields(error), requestId }, "failed to persist chat");
      }
    },
  });

  // onEnd runs before the SDK closes the stream. Report a failed commit before [DONE].
  const checked = stream.pipeThrough(
    new TransformStream<UIMessageChunk, UIMessageChunk>({
      flush(controller) {
        if (saveFailed)
          controller.enqueue({
            type: "error",
            errorText: saveFailure("Не удалось сохранить диалог. Скопируйте ответ перед обновлением."),
          });
      },
    }),
  );
  return createUIMessageStreamResponse({ stream: checked, consumeSseStream: consumeStream });
});
