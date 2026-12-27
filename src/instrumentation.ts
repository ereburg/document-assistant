export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  await startServices();
}

async function startServices() {
  try {
    const { ensureDatabase } = await import("./server/db/bootstrap");
    await ensureDatabase();
    const { startWorker } = await import("./server/ingest/worker");
    const { startDemoCleanup } = await import("./server/auth/demo-cleanup");
    startWorker();
    startDemoCleanup();
  } catch {
    console.error("database bootstrap failed, retrying in 15 seconds");
    setTimeout(startServices, 15000).unref();
  }
}
