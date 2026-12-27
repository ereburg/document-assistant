import "server-only";

import { getEnv } from "@/server/config/env";
import { betterAuthUrl } from "@/server/auth/secret";
import { OPENROUTER_BASE_URL } from "./provider-endpoints";
import { isRetryableUpstream } from "./sanitize-error";

export class UpstreamHttpError extends Error {
  readonly status: number;

  constructor(status: number, message = "upstream_error") {
    super(message);
    this.name = "UpstreamHttpError";
    this.status = status;
  }
}

function platformKey() {
  const key = getEnv().OPENROUTER_API_KEY?.trim();
  if (!key) throw new UpstreamHttpError(503, "platform_unconfigured");
  return key;
}

function platformHeaders(apiKey: string) {
  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    "HTTP-Referer": betterAuthUrl(),
    "X-Title": "Document Assistant",
  };
}

function mergeHeaders(initHeaders: HeadersInit | undefined, extra: Record<string, string>) {
  const headers = new Headers(initHeaders);
  for (const [key, value] of Object.entries(extra)) headers.set(key, value);
  return headers;
}

const CHAT_ATTEMPT_TIMEOUT_MS = 9_000;
const CHAT_CHAIN_BUDGET_MS = 22_000;

// Headers do not guarantee that the model will keep sending data.
// Never replay a body once it has been handed to the SDK.
function watchBody(response: Response, signal: AbortSignal, idleMs: number) {
  if (!response.body) return response;
  const reader = response.body.getReader();
  let stop: () => void;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      stop = () => {
        signal.removeEventListener("abort", abort);
      };
      function abort() {
        stop();
        controller.error(signal.reason);
        void reader.cancel(signal.reason).catch(() => undefined);
      }
      if (signal.aborted) abort();
      else signal.addEventListener("abort", abort, { once: true });
    },
    async pull(controller) {
      const timer = setTimeout(() => {
        stop();
        const error = new Error("Model stream timeout");
        controller.error(error);
        void reader.cancel(error).catch(() => undefined);
      }, idleMs);
      try {
        const result = await reader.read();
        if (result.done) {
          stop();
          controller.close();
        } else controller.enqueue(result.value);
      } catch (error) {
        stop();
        controller.error(error);
      } finally {
        clearTimeout(timer);
      }
    },
    cancel(reason) {
      stop();
      return reader.cancel(reason);
    },
  });
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}
export async function openRouterChatFetch(
  models: string[],
  apiKey = platformKey(),
  idleMs = 30_000,
): Promise<typeof fetch> {
  return (async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const originalBody = typeof init?.body === "string" ? init.body : undefined;
    const deadline = Date.now() + CHAT_CHAIN_BUDGET_MS;
    let lastError: unknown;
    for (const model of models) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(CHAT_ATTEMPT_TIMEOUT_MS, remaining));
      try {
        const body = originalBody ? rewriteModel(originalBody, model) : originalBody;
        const signal = init?.signal ? AbortSignal.any([init.signal, controller.signal]) : controller.signal;
        const response = await fetch(url, {
          ...init,
          body,
          signal,
          headers: mergeHeaders(init?.headers, platformHeaders(apiKey)),
        });
        clearTimeout(timer);
        if (response.ok) return watchBody(response, signal, idleMs);
        await response.body?.cancel().catch(() => undefined);
        const error = new UpstreamHttpError(response.status);
        if (!isRetryableUpstream(error) || model === models.at(-1)) {
          throw error;
        }
        lastError = error;
      } catch (error) {
        clearTimeout(timer);
        if (init?.signal?.aborted) throw error;
        lastError = error;
        const timedOut = controller.signal.aborted;
        if ((!timedOut && !isRetryableUpstream(error)) || model === models.at(-1) || Date.now() >= deadline)
          throw error;
      }
    }
    throw lastError instanceof Error ? lastError : new UpstreamHttpError(503);
  }) as typeof fetch;
}

function rewriteModel(raw: string, model: string) {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    parsed.model = model;
    return JSON.stringify(parsed);
  } catch {
    return raw;
  }
}

export async function openRouterEmbeddings(texts: string[], model: string, apiKey = platformKey()) {
  const response = await fetch(`${OPENROUTER_BASE_URL}/embeddings`, {
    method: "POST",
    headers: platformHeaders(apiKey),
    body: JSON.stringify({ model, input: texts }),
    signal: AbortSignal.timeout(4_000),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new UpstreamHttpError(response.status);
  }
  const payload = (await response.json()) as {
    data?: Array<{ embedding?: number[] }>;
    usage?: { prompt_tokens?: number; total_tokens?: number };
  };
  const embeddings = (payload.data ?? []).map((item) => item.embedding ?? []);
  if (embeddings.length !== texts.length || embeddings.some((vector) => vector.length === 0)) {
    throw new UpstreamHttpError(502);
  }
  return {
    embeddings,
    tokens: payload.usage?.total_tokens ?? payload.usage?.prompt_tokens ?? 0,
  };
}

export function byokOpenRouterFetch(apiKey: string): typeof fetch {
  return (async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    return fetch(url, {
      ...init,
      headers: mergeHeaders(init?.headers, { Authorization: `Bearer ${apiKey}` }),
    });
  }) as typeof fetch;
}
