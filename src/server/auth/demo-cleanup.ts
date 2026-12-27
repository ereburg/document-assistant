import "server-only";
import { logger } from "@/server/observability/logger";
import { safeErrorFields } from "@/server/observability/safe-error";
import { cleanupExpiredDemoUsers } from "./demo-user";

const state = globalThis as typeof globalThis & { demoCleanupStop?: () => void };

// Bootstrap runs the first pass. Schedule from completion so slow passes never overlap.
export function startDemoCleanup(run: () => Promise<number> = cleanupExpiredDemoUsers, intervalMs = 60_000) {
  if (state.demoCleanupStop) return state.demoCleanupStop;
  let stopped = false;
  async function tick() {
    const start = performance.now();
    try {
      const removed = await run();
      if (removed)
        logger.info(
          { removed, latencyMs: Math.round(performance.now() - start) },
          "expired demo accounts removed",
        );
    } catch (error) {
      logger.warn(safeErrorFields(error), "expired demo cleanup failed");
    } finally {
      if (!stopped) timer = setTimeout(tick, intervalMs).unref();
    }
  }
  let timer = setTimeout(tick, intervalMs).unref();
  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    delete state.demoCleanupStop;
  }
  state.demoCleanupStop = stop;
  return stop;
}
