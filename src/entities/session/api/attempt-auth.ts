"use client";

import { toast } from "@/shared/ui/toast";

let lastAuthError: string | undefined;

// A retry may create a second account. Always let the visitor initiate it.
export async function attemptAuth(
  title: string,
  rejected: string,
  request: (signal: AbortSignal) => Promise<number>,
) {
  if (lastAuthError) {
    toast.close(lastAuthError);
    lastAuthError = undefined;
  }
  const signal = AbortSignal.timeout(20_000);
  let status: number;
  try {
    status = await request(signal);
  } catch {
    lastAuthError = toast.add({
      type: "error",
      title,
      description: signal.aborted
        ? "Сервер долго не отвечает. Попробуйте ещё раз."
        : "Проверьте соединение и попробуйте ещё раз.",
    });
    return false;
  }
  if (status >= 200 && status < 300) return true;
  const description =
    status === 429
      ? "Слишком много попыток. Попробуйте позже."
      : status >= 500
        ? "Сервис временно недоступен. Попробуйте позже."
        : rejected;
  lastAuthError = toast.add({ type: "error", title, description });
  return false;
}
