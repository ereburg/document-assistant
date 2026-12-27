import "server-only";
import { logger } from "@/server/observability/logger";
import { processDocument } from "./process";

const state = globalThis as typeof globalThis & { indexingStarted?: boolean; indexingBusy?: boolean };

// after() and the polling loop share one slot. A busy process leaves jobs
// unclaimed in PostgreSQL so another replica can pick them up.
export async function tryIndex(id?: string, requestId?: string) {
  if (state.indexingBusy) return false;
  state.indexingBusy = true;
  try {
    return await processDocument(id, requestId);
  } finally {
    state.indexingBusy = false;
  }
}

// One job at a time per Node process. PostgreSQL arbitrates across replicas.
export function startWorker() {
  if (state.indexingStarted) return;
  state.indexingStarted = true;
  async function tick() {
    let delay = 2000;
    try {
      if (await tryIndex()) delay = 0;
    } catch {
      logger.error("document queue unavailable");
      delay = 15000;
    }
    setTimeout(tick, delay).unref();
  }
  void tick();
}
