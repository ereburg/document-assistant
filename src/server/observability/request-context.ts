import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

export type RequestStore = {
  requestId: string;
};

export const requestContext = new AsyncLocalStorage<RequestStore>();

export function withRequest<T>(request: Request, fn: () => Promise<T>): Promise<T> {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  return requestContext.run({ requestId }, fn);
}

export function currentRequestId(): string | undefined {
  return requestContext.getStore()?.requestId;
}
