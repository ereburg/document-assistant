export function announcedBody(header: string | null, maxBytes: number) {
  if (!header) return "missing" as const;
  const length = Number(header);
  if (!Number.isFinite(length) || length < 0) return "missing" as const;
  if (length > maxBytes + 64 * 1024) return "too_large" as const;
  return "ok" as const;
}
