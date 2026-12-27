import "server-only";
import { logger } from "@/server/observability/logger";
import { processDocument } from "./process";

const state = globalThis as typeof globalThis & { indexingStarted?: boolean };

// One job at a time per Node process. PostgreSQL arbitrates across replicas.
export function startWorker() {
  if (state.indexingStarted) return;
  state.indexingStarted = true;
  async function tick() {
    let delay = 2000;
    try {
      if (await processDocument()) delay = 0;
    } catch {
      logger.error("document queue unavailable");
      delay = 15000;
    }
    setTimeout(tick, delay).unref();
  }
  void tick();
}
