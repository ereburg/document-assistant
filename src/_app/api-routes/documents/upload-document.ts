import { after } from "next/server";
import { z } from "zod";
import { sessionDocumentRoom } from "@/server/documents/limits";
import { getEnv } from "@/server/config/env";
import { announcedBody } from "@/server/ingest/body-limit";
import { detectDocumentKind } from "@/server/ingest/detect";
import { tryIndex } from "@/server/ingest/worker";
import { BodyTooLargeError, InvalidUploadFormError, readUploadForm } from "@/server/ingest/read-upload-form";
import {
  DocumentLimitError,
  StorageLimitError,
  enqueueDocument,
  findUploadOperation,
} from "@/server/ingest/queue";
import { readUpload } from "@/server/ingest/storage";
import { logger } from "@/server/observability/logger";
import { safeErrorFields } from "@/server/observability/safe-error";
import { isPayloadTooLarge, payloadTooLargeMessage } from "@/server/observability/humanize";
import { currentRequestId } from "@/server/observability/request-context";
import { getEmbeddingProvider } from "@/server/ingest/embed";
import { assertWithinDailyLimit, DailyLimitError } from "@/server/llm/usage";
import { storedDocumentCount } from "@/server/documents/stored-count";
import { takeActorRateLimit } from "@/server/rate-limit/pg-rate-limit";
import { jsonError, rateLimitedError } from "../lib/json-error";
import { withApiUser } from "../lib/require-api-user";

const TYPE_ERROR = "Нужен PDF, DOCX или Markdown до 10 МБ";

export const POST = withApiUser(async (request, user) => {
  const env = getEnv();
  const announced = announcedBody(request.headers.get("content-length"), env.MAX_UPLOAD_BYTES);
  // Hosted proxies often drop Content-Length and forward a chunked body.
  // Size is enforced while the stream is read, so a missing header is not a format error.
  if (announced === "too_large") return jsonError(413, "payload_too_large", payloadTooLargeMessage());
  try {
    const userId = user.id;
    const owner = request.headers.get("x-workspace-owner");
    if (owner !== null && owner !== userId)
      return jsonError(403, "workspace_changed", "Сессия изменилась. Выберите файл заново.");
    const operation = request.headers.get("idempotency-key");
    if (operation !== null && !z.string().uuid().safeParse(operation).success)
      return jsonError(400, "invalid_operation", "Некорректный идентификатор загрузки.");
    const existing = operation ? await findUploadOperation(userId, operation) : undefined;
    if (!existing) {
      try {
        if (getEmbeddingProvider().id === "openai-compatible") await assertWithinDailyLimit(userId);
      } catch (error) {
        if (error instanceof DailyLimitError) return jsonError(429, "daily_limit", error.message);
        throw error;
      }
      const room = sessionDocumentRoom(await storedDocumentCount(userId));
      if (!room.ok) return jsonError(429, "session_document_limit", room.message);
    }
    // Confirming a received upload must work even after the last upload slot.
    const limited = await takeActorRateLimit(request.headers, userId, existing ? "document_retry" : "upload");
    if (!limited.ok) return rateLimitedError(limited.retryAfterSeconds, limited.message);
    const form = await readUploadForm(request, env.MAX_UPLOAD_BYTES);
    const file = form.get("file");
    if (!(file instanceof File)) return jsonError(400, "missing_file", "Файл не передан");
    if (file.size <= 0) return jsonError(400, "empty_file", "Файл пустой. Выберите PDF, DOCX или Markdown.");
    if (file.size > env.MAX_UPLOAD_BYTES) {
      return jsonError(413, "payload_too_large", payloadTooLargeMessage());
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength > env.MAX_UPLOAD_BYTES)
      return jsonError(413, "payload_too_large", payloadTooLargeMessage());
    const title = z
      .string()
      .min(1)
      .max(300)
      .parse(file.name || "document");
    const detected = detectDocumentKind(bytes, title);
    if (!detected) return jsonError(415, "unsupported_type", TYPE_ERROR);

    const id = crypto.randomUUID();
    const previous =
      existing ??
      (await enqueueDocument(
        { id, userId, title, mime: detected.mime, uploadOperationId: operation },
        bytes,
      ));
    if (previous) {
      if (previous.status === "uploading")
        return jsonError(409, "upload_pending", "Файл ещё загружается. Повторите проверку чуть позже.");
      if (previous.status === "deleting")
        return jsonError(409, "upload_removed", "Файл удаляется. Выберите файл заново.");
      const original = await readUpload(previous.id).catch(() => null);
      if (!original)
        return jsonError(503, "upload_unavailable", "Не удалось подтвердить загрузку. Попробуйте ещё раз.");
      if (previous.title !== title || previous.size !== bytes.byteLength || !original.equals(bytes))
        return jsonError(409, "upload_mismatch", "Состав загрузки изменился. Выберите файл заново.");
      return Response.json({ id: previous.id, status: previous.status });
    }
    const requestId = currentRequestId() ?? id;
    after(async () => {
      await tryIndex(id, requestId);
    });
    logger.info({ documentId: id, mime: detected.mime, bytes: bytes.byteLength }, "document queued");
    return Response.json({ id, status: "queued" }, { status: 201 });
  } catch (error) {
    if (error instanceof StorageLimitError) return jsonError(507, "storage_limit", error.message);
    if (error instanceof DocumentLimitError) return jsonError(429, "session_document_limit", error.message);
    logger.error(safeErrorFields(error), "document upload failed");
    if (error instanceof BodyTooLargeError || isPayloadTooLarge(error)) {
      return jsonError(413, "payload_too_large", payloadTooLargeMessage());
    }
    if (error instanceof InvalidUploadFormError) {
      return jsonError(
        400,
        "invalid_form",
        "Не удалось прочитать файл. Отправьте PDF, DOCX или Markdown ещё раз.",
      );
    }
    if (error instanceof z.ZodError) return jsonError(400, "bad_filename", "Некорректное имя файла.");
    return jsonError(400, "upload_failed", "Не удалось принять файл. Попробуйте ещё раз.");
  }
});
