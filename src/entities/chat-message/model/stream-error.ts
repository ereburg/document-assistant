// AI SDK passes a stream error through a single string (Error.message).
export function saveFailure(message: string) {
  return JSON.stringify({ error: { code: "chat_save_failed", message } });
}
export function chatError(message: string) {
  try {
    const error = JSON.parse(message)?.error;
    if (typeof error?.message === "string" && error.message.trim() && typeof error.code === "string")
      return { code: error.code as string, message: error.message as string };
  } catch {
    // Providers and network failures may return plain text.
  }
  return { code: undefined, message };
}
