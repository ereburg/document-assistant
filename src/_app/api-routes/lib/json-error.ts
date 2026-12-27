export function jsonError(status: number, code: string, message: string, headers?: HeadersInit) {
  return Response.json({ error: { code, message } }, { status, headers });
}

export function rateLimitedError(
  retryAfterSeconds: number,
  message = "Слишком много запросов. Попробуйте позже.",
) {
  const retryAfter = Math.max(1, Math.ceil(retryAfterSeconds));
  return jsonError(429, "rate_limited", message, { "Retry-After": String(retryAfter) });
}
