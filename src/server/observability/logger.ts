import "server-only";

import pino from "pino";
import { requestContext } from "./request-context";

export const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  base: { service: "document-assistant" },
  messageKey: "message",
  mixin() {
    const store = requestContext.getStore();
    return store ? { requestId: store.requestId } : {};
  },
});
