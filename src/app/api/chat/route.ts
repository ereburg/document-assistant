import { boundedBody, BodyTooLarge } from "@/lib/body";
import { searchForTurn } from "@/lib/chat/lifecycle";
import { streamAnswer } from "@/lib/chat/stream";
import { applyTurn } from "@/lib/chat/turn";
import { turnSchema } from "@/lib/contracts";
import { resolveChatModel } from "@/lib/llm/providers";
import { assertWithinDailyLimit, DailyLimitError } from "@/lib/llm/usage";
import { logger } from "@/lib/logger";
import { ChatConflict, loadChat } from "@/lib/rag/persist";
import { latestUserText } from "@/lib/rag/question";
import { currentRequestId, withRequest } from "@/lib/request-context";
import { getSessionId } from "@/lib/session";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withRequest(request, async () => {
    const requestId = currentRequestId() ?? crypto.randomUUID();
    try {
      const body = await boundedBody(request, 65536);
      const parsed = turnSchema.safeParse(await body.json().catch(() => null));
      if (!parsed.success) return new Response("Некорректный запрос", { status: 400 });
      const { id, provider } = parsed.data;
      const sessionId = await getSessionId();
      const chat = await loadChat(sessionId, id);
      const messages = applyTurn(chat?.messages ?? [], parsed.data);
      const question = latestUserText(messages);
      if (!question) return new Response("Напишите вопрос", { status: 400 });
      await assertWithinDailyLimit(sessionId);
      const documentIds = messages.findLast((m) => m.role === "user")?.metadata?.documentIds;
      const context = {
        documentIds,
        sessionId,
        requestId,
        externalId: id,
        previousId: parsed.data.previousId,
        question,
      };
      const { sources, latencyMs } = await searchForTurn(context);
      const chatModel = sources.length ? resolveChatModel(provider) : null;
      return streamAnswer(
        { ...context, sources, retrievalMs: latencyMs, chatModel, started: Date.now() },
        messages,
        request.signal,
      );
    } catch (error) {
      if (error instanceof BodyTooLarge) return new Response("Слишком большой запрос", { status: 413 });
      if (error instanceof DailyLimitError) return new Response(error.message, { status: 429 });
      if (error instanceof ChatConflict)
        return new Response("Диалог изменился. Откройте его заново из истории.", { status: 409 });
      logger.error({ requestId, err: error }, "chat request failed");
      return new Response("Не удалось получить ответ. Проверьте подключение и настройки модели.", {
        status: 503,
      });
    }
  });
}
