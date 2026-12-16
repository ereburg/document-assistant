export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  try {
    const { ensureDatabase } = await import("./server/db/bootstrap");
    await ensureDatabase();
  } catch {
    console.error("database bootstrap will retry on the next request");
  }
}
