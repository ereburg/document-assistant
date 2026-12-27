import "server-only";

export async function startServices() {
  try {
    const { ensureDatabase } = await import("./db/bootstrap");
    await ensureDatabase();
    const { startWorker } = await import("./ingest/worker");
    const { startDemoCleanup } = await import("./auth/demo-cleanup");
    startWorker();
    startDemoCleanup();
  } catch {
    console.error("database bootstrap failed, retrying in 15 seconds");
    setTimeout(startServices, 15000).unref();
  }
}
