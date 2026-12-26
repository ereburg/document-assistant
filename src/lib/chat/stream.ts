import { createHmac } from "node:crypto";
import { signature } from "@/lib/session-token";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  tool,
  toUIMessageStream,
  type ToolSet,
} from "ai";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { deliverLead } from "@/lib/leads";
import { costRub } from "@/lib/llm/pricing";
import { logger } from "@/lib/logger";
import { isSuspicious } from "@/lib/rag/guard";
import { buildSystemPrompt } from "@/lib/rag/prompt";
import { NO_ANSWER, type ChatMetadata, type ChatUIMessage } from "@/lib/rag/types";

import { finishTurn, type AnswerContext } from "./lifecycle";

function approvalSecret(sessionId: string, chatId: string) {
  const env = getEnv();
  return createHmac("sha256", env.TOOL_APPROVAL_SECRET ?? signature("approval"))
    .update(JSON.stringify([sessionId, chatId]))
    .digest("hex");
}

export function streamAnswer(context: AnswerContext, messages: ChatUIMessage[], signal: AbortSignal) {
  const { question, sessionId, externalId, requestId, sources, retrievalMs, chatModel, started } = context;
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
              execute: async (input, { toolCallId }) =>
                deliverLead({
                  ...input,
                  toolCallId,
                  sessionId,
                  externalChatId: externalId,
                  requestId,
                }),
            }),
          }
        : undefined;
      let firstTokenMs: number | undefined;
      const result = streamText({
        onChunk({ chunk }) {
          if (chunk.type === "text-delta" && chunk.text && firstTokenMs === undefined) {
            firstTokenMs = Date.now() - started;
          }
        },
        model: chatModel.model,
        system: buildSystemPrompt(sources, isSuspicious(question)),
        messages: await convertToModelMessages(messages.slice(-100)),
        abortSignal: signal,
        maxOutputTokens: 2048,
        tools,
        toolApproval: tools ? { create_lead: "user-approval" } : undefined,
        experimental_toolApprovalSecret: approvalSecret(sessionId, externalId),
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
            const usageMissing = !inputTokens && !outputTokens;
            return {
              provider: chatModel.providerId,
              model: chatModel.modelId,
              inputTokens,
              outputTokens,
              costRub: usageMissing
                ? undefined
                : costRub({ kind: "chat", provider: chatModel.providerId, inputTokens, outputTokens }),
              latencyMs: Date.now() - started,
              firstTokenMs,
              retrievalMs,
              usageMissing,
              toolsUnavailable: !chatModel.supportsTools,
            } satisfies ChatMetadata;
          },
        }),
      );
    },
    onEnd: async ({ messages: finalMessages, isAborted, isCancelled, outcome }) => {
      if (outcome.status === "failed") return;
      await finishTurn(context, finalMessages, isAborted || !!isCancelled);
    },
  });
  return createUIMessageStreamResponse({ stream });
}
