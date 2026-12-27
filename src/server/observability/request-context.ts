import "server-only";
import { requestContext } from "./request-store";
import { logger } from "./logger";
import { safeErrorFields } from "./safe-error";

const groups = new Set([
  "auth",
  "chat",
  "chats",
  "documents",
  "health",
  "providers",
  "ready",
  "settings",
  "usage",
]);
export function requestFields(request: Request, status: number, latencyMs: number) {
  const group = new URL(request.url).pathname.split("/")[2];
  return { group: groups.has(group) ? group : "other", status, latencyMs: Math.round(latencyMs) };
}

export function withRequest<T extends Response>(request: Request, fn: () => Promise<T>): Promise<T> {
  const header = request.headers.get("x-request-id");
  const requestId =
    header && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(header)
      ? header
      : crypto.randomUUID();
  return requestContext.run({ requestId }, async () => {
    const started = performance.now();
    try {
      const response = await fn();
      // This measures response headers. Streaming completion is timed by the chat handler.
      const latency = performance.now() - started;
      if (response.status >= 400 || latency >= 1000)
        logger.warn(requestFields(request, response.status, latency), "slow or unsuccessful response");
      return response;
    } catch (error) {
      logger.error(
        { ...requestFields(request, 500, performance.now() - started), ...safeErrorFields(error) },
        "request failed",
      );
      throw error;
    }
  });
}
export function currentRequestId() {
  return requestContext.getStore()?.requestId;
}
